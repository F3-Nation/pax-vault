"use client";

import {
  BreadcrumbItem,
  Breadcrumbs as HeroBreadcrumbs,
} from "@heroui/breadcrumbs";
import { useRouter } from "next/navigation";
import type { BreadcrumbEntry } from "@/lib/breadcrumb";

export type { BreadcrumbEntry };

type Props = {
  items: BreadcrumbEntry[];
};

/**
 * Navigation bar with a back button on the left and a breadcrumb trail on
 * the right. Intended for PWA use where the browser back button is hidden.
 */
export function Breadcrumb({ items }: Props) {
  const router = useRouter();

  return (
    <div className="flex items-start justify-between gap-4 w-full">
      <button
        onClick={() => router.back()}
        className="flex shrink-0 items-center gap-1 text-sm text-foreground/60 hover:text-foreground transition-colors"
      >
        ← Back
      </button>

      {/* HeroUI collapses the middle at 8 items by default; an event page has 8. */}
      <HeroBreadcrumbs
        maxItems={items.length + 1}
        className="min-w-0 text-sm"
        classNames={{ list: "flex-wrap justify-end" }}
      >
        {items.map((item, i) => (
          <BreadcrumbItem
            key={i}
            href={item.href}
            isCurrent={i === items.length - 1}
          >
            {item.label}
          </BreadcrumbItem>
        ))}
      </HeroBreadcrumbs>
    </div>
  );
}
