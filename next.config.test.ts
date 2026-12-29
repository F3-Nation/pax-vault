import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import FileSystemCache from "next/dist/server/lib/incremental-cache/file-system-cache";
import { nodeFs } from "next/dist/server/lib/node-fs-methods";
import {
  CachedRouteKind,
  IncrementalCacheKind,
} from "next/dist/server/response-cache";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import nextConfig from "./next.config";

describe("next.config data cache", () => {
  let distDir: string;

  beforeEach(async () => {
    distDir = await mkdtemp(join(tmpdir(), "pax-vault-next-cache-"));
  });
  afterEach(async () => {
    await rm(distDir, { recursive: true, force: true });
  });

  // Next never deletes fetch-cache files, and on Cloud Run they count against
  // the container's memory limit.
  it("serves unstable_cache entries without writing them to disk", async () => {
    const config: { experimental?: { isrFlushToDisk?: boolean } } = nextConfig;
    const cache = new FileSystemCache({
      fs: nodeFs,
      dev: false,
      // Next's own default is true when the option is unset.
      flushToDisk: config.experimental?.isrFlushToDisk ?? true,
      serverDistDir: join(distDir, "server"),
      maxMemoryCacheSize: 1024 * 1024,
      revalidatedTags: [],
      _requestHeaders: {},
    });

    await cache.set(
      "stats-page",
      {
        kind: CachedRouteKind.FETCH,
        data: { headers: {}, body: '{"posts":1}', status: 200, url: "" },
        revalidate: 3600,
      },
      { fetchCache: true, tags: ["pax-1"] },
    );

    expect(existsSync(join(distDir, "cache", "fetch-cache"))).toBe(false);
    const hit = await cache.get("stats-page", {
      kind: IncrementalCacheKind.FETCH,
      revalidate: 3600,
      tags: ["pax-1"],
      softTags: [],
    });
    expect(hit?.value).toMatchObject({ data: { body: '{"posts":1}' } });
  });
});
