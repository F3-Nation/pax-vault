/**
 * Public changelog data.
 *
 * Single source of truth for the /changelog page (and kept in sync with the
 * repo-root CHANGELOG.md). User-facing, plain-language entries only — internal
 * CI/deploy/refactor work is intentionally omitted. Newest release first.
 */

export type ChangeTag = "Added" | "Improved" | "Fixed";

export interface ChangelogSection {
  tag: ChangeTag;
  items: string[];
}

export interface ChangelogRelease {
  /** Human-readable period, e.g. "June 2026". */
  period: string;
  /** Short theme for the period. */
  title: string;
  sections: ChangelogSection[];
}

export const CHANGELOG: ChangelogRelease[] = [
  {
    period: "December 2026",
    title: "Territories and the Nation",
    sections: [
      {
        tag: "Added",
        items: [
          "A real Nation page — totals and trends for everyone logging in F3 Nation Data, plus every Sector. Open it from the menu.",
          "Fuller Sector, Territory, and Area pages — trends, fastest-growing regions, regions new to PAX Vault, new AOs, and when and how PAX work out.",
          "Health section on those pages — regions whose posts have dropped or that have stopped logging, how many new PAX come back, and Kotter counts.",
          "Quick time buttons on those pages: 30 days, 90 days, 6 months, year to date, 12 months, or all time. Percentages only compare regions that logged throughout both periods, so regions joining PAX Vault don't look like growth.",
          "Last 30 Days and Last 12 Months date filters on Region, AO, and PAX pages.",
          "Trends on Region, AO, and PAX pages — a chart, and how the totals compare with the period before. They follow the page's filters, so set a date range to see changes.",
          "Growing and new AOs on Region pages, and the AOs a PAX posted at for the first time on PAX pages.",
          "Health on Region and AO pages — AOs whose posts have dropped or that have stopped logging, how much the busiest Qs carry, and how many new PAX come back.",
          "Territory pages — totals for a Territory and a breakdown of every Area in it. Sector pages now list their Territories too.",
          "Search now finds Sectors, Territories, and Areas, not just Regions, AOs, and PAX.",
        ],
      },
      {
        tag: "Improved",
        items: [
          "Search results show where each AO, Region, Area, and Territory sits in the Nation, so same-named sites are easy to tell apart.",
          "Breadcrumbs show the full path — Nation → Sector → Territory → Area → Region → AO — and skip levels that don't apply. PAX pages keep just the home region link under the name.",
          "The AO Breakdown on Region pages shows posts, and how they changed.",
        ],
      },
      {
        tag: "Fixed",
        items: [
          "Typos no longer inflate average PAX. A workout entered with an impossible PAX count (over 500) now counts the PAX actually listed.",
        ],
      },
    ],
  },
  {
    period: "September 2026",
    title: "The 8 Box",
    sections: [
      {
        tag: "Added",
        items: [
          '8 Box on your PAX page — the F3 vision board (Concentrica, 1st/2nd/3rd F, Jester, Mental Sharpness, Date Night, ALR), now in PAX Vault. Open your own PAX page and tap 8 Box, or use "Your 8 Box" in the menu.',
          "Draft, then publish. Fill in what you can and save a draft as often as you like — nobody else can see it. When it's ready, publish it as a numbered version. Published versions can't be edited, only deleted, so your history stays honest.",
          "Quarterly history. Every published version is kept, labelled with its period (the current quarter by default). Delete the ones you don't want.",
          "Share with your shield lock. Download any version as a PNG, print it to PDF, or turn on a share link so any signed-in PAX can open that version read-only. Turn the link off to revoke it.",
          '"Why it matters" video on the home page — a 45-second, captioned walkthrough of what PAX Vault is for: the view for region leadership, for Site Qs, and for every PAX, and how the data helps leaders pick up the six and celebrate milestones. No sign-in needed to watch. (Like the previews, it uses made-up names and numbers.)',
        ],
      },
    ],
  },
  {
    period: "August 2026",
    title: "A real front door",
    sections: [
      {
        tag: "Added",
        items: [
          "Redesigned home page — the page you land on before signing in now shows what PAX Vault actually does, with previews of the region leaderboards, the AO day-of-week attendance heatmap, FNG growth, upcoming achievements, search, and filter chips. (The previews use made-up names and numbers; real data still requires sign-in.)",
          "Drill-down map on the home page laying out the full Nation → Sector → Area → Region → AO → PAX hierarchy.",
          'F3 glossary on the home page — PAX, Post, Q, AO, FNG, Kotter, Bestie, and Region — plus a "who it\'s for" section for Site Qs, Nantans, and Weasel Shakers.',
        ],
      },
      {
        tag: "Improved",
        items: [
          'Signed-in visitors now get real entry points from the home page — "Your Region" and "Your Stats" buttons that go straight to your own home region and PAX page, plus the Nation dashboard and sample links — instead of generic marketing copy.',
          'The same "Your Region" and "Your Stats" shortcuts are in the navbar menu, so they\'re one tap away from any page.',
        ],
      },
      {
        tag: "Fixed",
        items: [
          'The home page\'s "Sample PAX" and "Sample Region" buttons no longer bounce signed-out visitors straight back to the home page. Those links now appear only once you\'re signed in, where they actually work.',
        ],
      },
    ],
  },
  {
    period: "June 2026",
    title: "Attendance accuracy",
    sections: [
      {
        tag: "Added",
        items: [
          'Ghost & Fart Sack stats on PAX pages — each PAX now shows how many events they "ghosted" (posted unannounced) and how many they "fart sacked" (signed up but no-showed).',
          "Fart Sack King & Ghost King — AO, Region, Area, and Sector pages crown the PAX with the most no-shows and the most unannounced posts. Ties are handled gracefully (tap to see everyone tied).",
          "Fart Sackers in event rosters — event details now list no-shows as their own labeled group, and roster sections are clearly labeled Qs / PAX / Fart Sackers. Ghost attendees are shown muted so no-shows stand out.",
        ],
      },
      {
        tag: "Improved",
        items: [
          'No-shows are now excluded from attendance counts, rosters, "Unique PAX Met," bestie, and leaderboards — so the numbers reflect who actually posted.',
          "Added helpful tooltips explaining the new Ghost and Fart Sack stats.",
        ],
      },
      {
        tag: "Fixed",
        items: [
          'Region names no longer show "Unknown" after using "Load all events."',
        ],
      },
    ],
  },
  {
    period: "May 2026",
    title: "Insights & leaderboards",
    sections: [
      {
        tag: "Added",
        items: [
          "AO intelligence charts on region pages: unique PAX over time, FNG acquisition, unique Qs per AO, Q-depth per AO, and a day-of-week attendance heatmap.",
          '"Q Rate" sorting mode on the region Leaders card.',
        ],
      },
    ],
  },
  {
    period: "April 2026",
    title: "Full hierarchy & smarter search",
    sections: [
      {
        tag: "Added",
        items: [
          "Area and Sector pages — completing the full Nation → Sector → Area → Region → AO drill-down.",
          "Breadcrumb navigation to move up and down the hierarchy.",
          '"Include Inactive" toggle in search to find retired regions, AOs, and PAX.',
          "Achievements card refinements (milestones and anniversaries).",
        ],
      },
      {
        tag: "Fixed",
        items: [
          'Corrected places where "Sectors" were mislabeled — they\'re now "Areas."',
        ],
      },
    ],
  },
  {
    period: "March 2026",
    title: "Search, achievements & polish",
    sections: [
      {
        tag: "Added",
        items: [
          "Unified search — one command-palette-style bar covering PAX, Regions, and AOs, with keyboard navigation. PAX results show home region to tell apart duplicate names.",
          "Upcoming Achievements card on region pages — PAX approaching post/Q milestones or FNG anniversaries.",
          "Co-Qs shown on event cards, color-coded (Q blue, Co-Q purple).",
        ],
      },
      {
        tag: "Improved",
        items: [
          'Clearer "where am I" context lines (PAX show "AO – Region," AO pages show Region, region pages list their AOs).',
          'Meaningful browser-tab titles like "[Name] | PAX Vault."',
          "After signing in, you land on your own PAX page.",
          "Roster and card tooltips explain what each stat means.",
        ],
      },
      {
        tag: "Fixed",
        items: [
          "PAX FNG date now falls back to the first event date when not set.",
        ],
      },
    ],
  },
  {
    period: "February 2026",
    title: "Sign-in & reliability",
    sections: [
      {
        tag: "Added",
        items: [
          "Sign in with F3 Nation (single sign-on).",
          "Installed app (PWA) now reopens to the exact page you were on, including your filters.",
        ],
      },
      {
        tag: "Fixed",
        items: [
          'Search no longer errors out or falsely reports "no results."',
          'Region and search pages no longer show "data not available" for valid entries.',
          "Resolved a sign-in outage shortly after launch.",
        ],
      },
    ],
  },
  {
    period: "January 2026",
    title: "Filters & a big speed-up",
    sections: [
      {
        tag: "Added",
        items: [
          "Filter drawer (mobile and desktop) for a cleaner filtering experience.",
          'Exclusion filters (filter options out) and an "Unknown AO" option.',
          "Active-filter chips under the page header so you can see — and now remove — what's applied.",
        ],
      },
      {
        tag: "Improved",
        items: [
          "Major performance work: page loads dropped from roughly 10–30 seconds to about 1–3 seconds.",
        ],
      },
      {
        tag: "Fixed",
        items: [
          "Repaired PAX search.",
          'Unassigned events now appear under "Unknown AO" instead of disappearing.',
          "Removed broken event links.",
        ],
      },
    ],
  },
  {
    period: "December 2025",
    title: "First release",
    sections: [
      {
        tag: "Added",
        items: [
          "Region stats pages with upcoming events and 1st/2nd/3rd-F (Kotter) breakdowns.",
          "Custom date-range filtering on PAX and region pages.",
        ],
      },
      {
        tag: "Fixed",
        items: [
          "PAX with no F3 name now show their ID instead of a blank, and PAX → region links work correctly.",
          "Upcoming Events handles missing AOs and locations.",
        ],
      },
    ],
  },
];
