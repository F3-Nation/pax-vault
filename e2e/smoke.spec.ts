import { test, expect, type BrowserContext } from "@playwright/test";
import { createHmac } from "crypto";

/**
 * Mint a `__session` cookie the same way src/lib/auth/session.ts does, so the
 * smoke test can exercise authenticated pages without driving real OAuth.
 * (Replicated here because Playwright does not resolve the app's "@/" alias.
 * Keep in sync with createSessionValue / SESSION_COOKIE_NAME.)
 */
function mintSessionValue(email: string, paxId?: number): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is required (load it from .env.local)");
  }
  const payload = {
    sub: email,
    email,
    name: "Smoke Test",
    // Mirrors what the OAuth callback stamps: when a paxId is given the
    // session is "this PAX", otherwise it's an authorized email with no PAX
    // record (so owner-only surfaces like the 8 Box stay hidden).
    ...(paxId != null ? { paxId, paxLookedUp: true } : { paxLookedUp: true }),
    iat: Math.floor(Date.now() / 1000),
  };
  const json = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(json)
    .digest("base64url");
  return `${json}.${signature}`;
}

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "https://localhost:3001";
const SAMPLE_REGION = process.env.SAMPLE_REGION;
const SAMPLE_PAX = process.env.SAMPLE_PAX
  ? Number(process.env.SAMPLE_PAX)
  : undefined;

async function signIn(context: BrowserContext, paxId?: number) {
  await context.addCookies([
    {
      name: "__session",
      value: mintSessionValue("smoke@pax-vault.test", paxId),
      domain: new URL(BASE_URL).hostname,
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    },
  ]);
}

test.describe("pax-vault smoke", () => {
  test("public landing page renders", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/PAX Vault/i).first()).toBeVisible();
    const levels = [
      "Nation",
      "Sector",
      "Territory",
      "Area",
      "Region",
      "AO",
      "PAX",
    ];
    await expect(
      page.locator("#tour").getByText(new RegExp(`^(${levels.join("|")})$`)),
    ).toHaveText(levels);
  });

  test("unauthenticated stats route redirects to landing", async ({ page }) => {
    await page.goto(`/stats/region/${SAMPLE_REGION ?? "1"}`);
    // Middleware bounces unauthenticated users back to "/".
    await expect(page).toHaveURL(/\/(\?.*)?$/);
  });

  test("authenticated region dashboard loads", async ({ page, context }) => {
    test.skip(!SAMPLE_REGION, "SAMPLE_REGION not set in .env.local");
    await signIn(context);
    await page.goto(`/stats/region/${SAMPLE_REGION}`);
    await expect(page).toHaveURL(new RegExp(`/stats/region/${SAMPLE_REGION}`));
    // Some dashboard chrome should render once the data resolves.
    await expect(page.getByText(/Summary|Leaders/i).first()).toBeVisible({
      timeout: 15000,
    });
  });

  // 8 Box: read-only checks of the owner gate. Never writes (no draft save,
  // publish, or delete) — these run against real BigQuery data.
  test("own 8 Box page renders for its owner", async ({ page, context }) => {
    test.skip(!SAMPLE_PAX, "SAMPLE_PAX not set in .env.local");
    await signIn(context, SAMPLE_PAX);
    await page.goto(`/stats/pax/${SAMPLE_PAX}/8box`);
    await expect(page.getByText(/8 Box/i).first()).toBeVisible({
      timeout: 15000,
    });
    // Either an existing board/history or the first-run empty state — both
    // are owner-only content; the "private" card must NOT appear.
    await expect(page.getByText(/This 8 Box is private/i)).toHaveCount(0);
  });

  test("someone else's 8 Box shows the private card", async ({
    page,
    context,
  }) => {
    test.skip(!SAMPLE_PAX, "SAMPLE_PAX not set in .env.local");
    await signIn(context); // authorized email, no PAX record
    await page.goto(`/stats/pax/${SAMPLE_PAX}/8box`);
    await expect(page.getByText(/This 8 Box is private/i)).toBeVisible({
      timeout: 15000,
    });
  });

  test("authenticated search API returns a well-formed 200", async ({
    context,
  }) => {
    await signIn(context);
    const res = await context.request.get("/api/search?q=no");
    expect(res.status()).toBe(200);
    const body = await res.json();
    for (const group of [
      "sectors",
      "territories",
      "areas",
      "regions",
      "aos",
      "pax",
    ])
      expect(body).toHaveProperty(group);
  });

  test("a territory found by search opens with its breadcrumb", async ({
    page,
    context,
  }) => {
    await signIn(context);
    const res = await context.request.get("/api/search?q=carolina");
    const [territory] = (await res.json()).territories;
    expect(territory.trail.length).toBeGreaterThan(0);
    await page.goto(`/stats/territory/${territory.id}`);
    await expect(page.getByRole("region", { name: "Totals" })).toBeVisible({
      timeout: 15000,
    });
    await expect(
      page.getByRole("link", { name: territory.trail[0] }).first(),
    ).toHaveAttribute("href", /\/stats\/sector\/\d+/);
  });

  test("org pages drill down from the Nation and keep the period", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await signIn(context);
    await page.goto("/stats/nation");
    const totals = page.getByRole("region", { name: "Totals" });
    await expect(totals).toBeVisible({ timeout: 30000 });
    for (const section of ["Trends", "Sectors", "Footprint", "Health"])
      await expect(
        page.getByRole("heading", { name: section, exact: true }),
      ).toBeVisible();

    // Switching the period updates the page and the URL.
    await page.getByRole("link", { name: "90 days" }).click();
    await expect(page).toHaveURL(/range=Last\+90\+Days/);

    // Follow the first row of each table down: Sector, Territory, Area, Region.
    for (const [table, level] of [
      ["Sectors", "sector"],
      ["Territories", "territory"],
      ["Areas", "area"],
      ["Regions", "region"],
    ]) {
      await page
        .getByRole("region", { name: table, exact: true })
        .getByRole("rowheader")
        .getByRole("link")
        .first()
        .click();
      await expect(page).toHaveURL(
        new RegExp(`/stats/${level}/\\d+\\?range=Last\\+90\\+Days`),
        { timeout: 30000 },
      );
      if (level !== "region")
        await expect(totals).toBeVisible({ timeout: 30000 });
    }
  });

  test("trends on region, AO and PAX pages follow the date filter", async ({
    page,
    context,
  }) => {
    test.skip(!SAMPLE_REGION, "SAMPLE_REGION not set in .env.local");
    test.setTimeout(90_000);
    await signIn(context);
    await page.goto(`/stats/region/${SAMPLE_REGION}`);
    const trends = page.getByRole("region", { name: "Trends", exact: true });
    await expect(trends).toBeVisible({ timeout: 30000 });
    await trends.getByRole("link", { name: "Show the last 12 months" }).click();
    await expect(page).toHaveURL(/range=Last\+12\+Months/);
    await expect(trends).toContainText("for the last 12 months", {
      timeout: 30000,
    });

    // The other tiles switch the chart.
    const fngs = trends.getByRole("button", { name: /^FNGs/ });
    await fngs.click();
    await expect(fngs).toHaveAttribute("aria-pressed", "true");

    // AO and PAX links keep the filter, and those pages have trends too.
    for (const level of ["ao", "pax"]) {
      await page.locator(`main a[href^="/stats/${level}/"]`).first().click();
      await expect(page).toHaveURL(
        new RegExp(
          `/stats/${level}/\\d+\\?range=Last(\\+|%20)12(\\+|%20)Months`,
        ),
        { timeout: 30000 },
      );
      await expect(trends).toContainText("for the last 12 months", {
        timeout: 30000,
      });
    }
  });

  test("an unknown org is not found", async ({ page, context }) => {
    await signIn(context);
    await page.goto("/stats/area/999999999");
    await expect(page.getByText(/not found|could not be found/i)).toBeVisible({
      timeout: 15000,
    });
  });
});
