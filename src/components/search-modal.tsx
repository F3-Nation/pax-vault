"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal, ModalContent, ModalBody } from "@heroui/modal";
import { Input } from "@heroui/input";
import { Avatar } from "@heroui/avatar";
import { Spinner } from "@heroui/spinner";
import { orgHref } from "@/lib/hierarchy";
import type { OrgSearchHit, SearchAllResult } from "@/lib/bq/search";

type SearchModalProps = {
  isOpen: boolean;
  onOpenChange: () => void;
};

type GroupKey = keyof SearchAllResult;

/** One rendered row; every group is flattened to this shape. */
type SearchResult = {
  key: string;
  href: string;
  name: string;
  /** Second line: the orgs above it, or a PAX's home region. */
  detail: string;
  image: string | null;
  isActive: boolean;
};

const EMPTY_RESULTS: SearchAllResult = {
  sectors: [],
  territories: [],
  areas: [],
  regions: [],
  aos: [],
  pax: [],
};

/** Display order, top of the hierarchy first. */
const GROUPS: ReadonlyArray<{ key: GroupKey; title: string }> = [
  { key: "sectors", title: "Sectors" },
  { key: "territories", title: "Territories" },
  { key: "areas", title: "Areas" },
  { key: "regions", title: "Regions" },
  { key: "aos", title: "AOs" },
  { key: "pax", title: "PAX" },
];

const sectionId = (key: GroupKey) => `search-section-${key}`;
const formatTrail = (trail: string[]) => trail.join(" › ");

function orgResult(org: OrgSearchHit): SearchResult {
  return {
    key: `${org.level}-${org.id}`,
    href: orgHref(org),
    name: org.name,
    detail: formatTrail(org.trail),
    image: org.logo_url,
    isActive: org.is_active,
  };
}

function toResults(data: SearchAllResult): Record<GroupKey, SearchResult[]> {
  return {
    sectors: data.sectors.map(orgResult),
    territories: data.territories.map(orgResult),
    areas: data.areas.map(orgResult),
    regions: data.regions.map((region) => ({
      key: `region-${region.region_id}`,
      href: orgHref({ level: "region", id: region.region_id }),
      name: region.region_name,
      detail: formatTrail(region.trail),
      image: region.logo_url,
      isActive: region.is_active,
    })),
    aos: data.aos.map((ao) => ({
      key: `ao-${ao.ao_id}`,
      href: orgHref({ level: "ao", id: ao.ao_id }),
      name: ao.ao_name,
      detail: formatTrail(ao.trail),
      image: ao.logo_url,
      isActive: ao.is_active,
    })),
    pax: data.pax.map((pax) => ({
      key: `pax-${pax.user_id}`,
      href: `/stats/pax/${pax.user_id}`,
      name: pax.f3_name || "Unknown PAX",
      detail: pax.home_region_name || "Unknown Region",
      image: pax.avatar_url,
      isActive: true,
    })),
  };
}

async function fetchSearchResults(url: string): Promise<SearchAllResult> {
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      (body as { error?: string }).error || `Request failed: ${res.status}`,
    );
  }
  return res.json() as Promise<SearchAllResult>;
}

export default function SearchModal({
  isOpen,
  onOpenChange,
}: SearchModalProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [data, setData] = useState<SearchAllResult>(EMPTY_RESULTS);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Non-empty groups in display order, each knowing where its first row sits in
  // the flat list used for keyboard nav.
  const { sections, allResults } = useMemo(() => {
    const results = toResults(data);
    const allResults: SearchResult[] = [];
    const sections = GROUPS.filter(({ key }) => results[key].length > 0).map(
      ({ key, title }) => {
        const offset = allResults.length;
        allResults.push(...results[key]);
        return { id: sectionId(key), title, offset, items: results[key] };
      },
    );
    return { sections, allResults };
  }, [data]);

  const hasQuery = query.trim().length >= 2;
  const hasResults = allResults.length > 0;

  const scrollToSection = useCallback((sectionId: string) => {
    const container = scrollContainerRef.current;
    const section = document.getElementById(sectionId);
    if (!container || !section) return;
    container.scrollTop = section.offsetTop - container.offsetTop;
  }, []);

  // Reset state when modal opens/closes.
  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setIncludeInactive(false);
      setData(EMPTY_RESULTS);
      setSearchError(null);
      setFocusedIndex(-1);
    }
  }, [isOpen]);

  // Debounced unified search — single API call.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setData(EMPTY_RESULTS);
      setLoading(false);
      setSearchError(null);
      setFocusedIndex(-1);
      return;
    }

    setLoading(true);
    setSearchError(null);
    setFocusedIndex(-1);

    let cancelled = false;
    const encoded = encodeURIComponent(q);
    const inactiveParam = includeInactive ? "&includeInactive=true" : "";

    const t = setTimeout(() => {
      fetchSearchResults(`/api/search?q=${encoded}${inactiveParam}`)
        .then((results) => {
          if (!cancelled) setData(results);
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setSearchError(
              err instanceof Error ? err.message : "Search failed",
            );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, includeInactive]);

  const navigate = useCallback(
    (result: SearchResult) => {
      router.push(result.href);
      onOpenChange();
    },
    [router, onOpenChange],
  );

  // Keyboard navigation.
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIndex((i) => Math.min(i + 1, allResults.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIndex((i) => Math.max(i - 1, -1));
      } else if (e.key === "Enter" && focusedIndex >= 0) {
        e.preventDefault();
        const result = allResults[focusedIndex];
        if (result) navigate(result);
      }
    },
    [allResults, focusedIndex, navigate],
  );

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="top"
      size="2xl"
      backdrop="blur"
      classNames={{
        base: "mt-16",
        body: "p-0",
      }}
      hideCloseButton
    >
      <ModalContent>
        <ModalBody>
          <div onKeyDown={handleKeyDown}>
            {/* Search input */}
            <div className="px-4 pt-4 pb-2">
              <Input
                ref={inputRef}
                autoFocus
                value={query}
                onValueChange={setQuery}
                placeholder="Search PAX, AOs, Regions, Areas..."
                variant="bordered"
                size="lg"
                isClearable
                onClear={() => setQuery("")}
                startContent={
                  loading ? (
                    <Spinner size="sm" color="primary" />
                  ) : (
                    <SearchIcon className="h-4 w-4 text-default-400" />
                  )
                }
              />
            </div>

            {/* Include inactive checkbox */}
            <div className="flex items-center gap-2 px-4 pb-2">
              <input
                id="include-inactive"
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="h-3.5 w-3.5 cursor-pointer accent-primary"
              />
              <label
                htmlFor="include-inactive"
                className="text-xs text-default-400 cursor-pointer select-none"
              >
                Include inactive search results
              </label>
            </div>

            {/* Jump-to-section bar — only when multiple sections have results */}
            {sections.length > 1 && (
              <div className="flex items-center gap-1 px-4 pb-2 text-xs text-default-400">
                <span className="mr-1">Jump to:</span>
                {sections.map((link, i) => (
                  <span key={link.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      className="text-primary hover:underline cursor-pointer"
                      onClick={() => scrollToSection(link.id)}
                    >
                      {link.title}
                    </button>
                    {i < sections.length - 1 && (
                      <span className="text-default-300">·</span>
                    )}
                  </span>
                ))}
              </div>
            )}

            {/* Results */}
            <div
              ref={scrollContainerRef}
              className="max-h-[60vh] overflow-y-auto pb-4"
            >
              {!hasQuery && (
                <div className="px-4 py-8 text-center text-sm text-default-400">
                  Type at least 2 characters to search
                </div>
              )}

              {hasQuery && !loading && !hasResults && !searchError && (
                <div className="px-4 py-8 text-center text-sm text-default-400">
                  No results found
                </div>
              )}

              {hasQuery && searchError && (
                <div className="px-4 py-4 text-center text-sm text-danger-500">
                  {searchError}
                </div>
              )}

              {hasQuery && loading && !hasResults && (
                <div className="flex items-center gap-2 px-4 py-3 text-xs text-default-400">
                  <Spinner size="sm" /> Searching...
                </div>
              )}

              {sections.map((section, i) => (
                <div
                  key={section.id}
                  id={section.id}
                  className={
                    i > 0 ? "border-t border-divider mt-1 pt-1" : "mt-2"
                  }
                >
                  <div className="px-4 py-1 text-xs font-semibold tracking-widest text-default-400">
                    {section.title === "AOs"
                      ? section.title
                      : section.title.toUpperCase()}
                  </div>
                  {section.items.map((result, j) => (
                    <ResultItem
                      key={result.key}
                      result={result}
                      isFocused={focusedIndex === section.offset + j}
                      onMouseEnter={() => setFocusedIndex(section.offset + j)}
                      onClick={() => navigate(result)}
                    />
                  ))}
                </div>
              ))}
            </div>

            {/* Footer: keyboard hints */}
            <div className="flex items-center gap-4 px-4 py-2 border-t border-divider text-xs text-default-400">
              <span>
                <kbd className="px-1 py-0.5 rounded bg-default-100 font-mono">
                  ↑↓
                </kbd>{" "}
                navigate
              </span>
              <span>
                <kbd className="px-1 py-0.5 rounded bg-default-100 font-mono">
                  ↵
                </kbd>{" "}
                select
              </span>
              <span>
                <kbd className="px-1 py-0.5 rounded bg-default-100 font-mono">
                  esc
                </kbd>{" "}
                close
              </span>
            </div>

            {/* Footer: duplicate PAX note */}
            <div className="px-4 py-2 border-t border-divider text-xs text-default-400">
              Seeing duplicate PAX results?{" "}
              <a
                href="https://forms.gle/XYcE4bwh55Qzvj5T6"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Submit a request to merge accounts.
              </a>
            </div>
          </div>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

// --- Sub-components ---

function ResultItem({
  result,
  isFocused,
  onMouseEnter,
  onClick,
}: {
  result: SearchResult;
  isFocused: boolean;
  onMouseEnter: () => void;
  onClick: () => void;
}) {
  const { name, detail, image, isActive } = result;
  return (
    <button
      type="button"
      className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors cursor-pointer ${
        isFocused
          ? "bg-primary-50 dark:bg-primary-900/20"
          : "hover:bg-default-100"
      }`}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
    >
      <Avatar
        alt={name}
        size="sm"
        src={image ?? undefined}
        className={`flex-shrink-0 ${isActive ? "" : "opacity-50"}`}
      />
      <div className="flex flex-col min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`text-sm font-medium truncate ${isActive ? "" : "text-default-400"}`}
          >
            {name}
          </span>
          {!isActive && (
            <span className="flex-shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-default-100 text-default-400 uppercase tracking-wide">
              Inactive
            </span>
          )}
        </div>
        {/* Wraps rather than truncates: the nearest parent is at the end. */}
        {detail && <span className="text-xs text-default-400">{detail}</span>}
      </div>
    </button>
  );
}

function SearchIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      {...props}
    >
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path
        d="M16.5 16.5L21 21"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
