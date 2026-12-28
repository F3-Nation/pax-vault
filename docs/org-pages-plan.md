# Nation, Sector, Territory and Area pages: plan

Status: built on `feat/org-pages`, 2026-12-28.

Changed while building, after checking the numbers on the DuckDB release:

- **Full history is stricter.** Logging at the start of the prior period was not
  enough: two regions with gaps showed over 1,000% growth. A region must also
  have logged in 75% of the prior period's weeks. That leaves 219 regions, with
  posts up 2.0%.
- **Gone quiet needs 10 workouts in 24 months**, so a region that logged once as
  a trial is not listed. New regions and AOs need 3 workouts.
- **Fastest growing skips** regions with under 100 prior posts, or whose workouts
  more than tripled, which means logging caught up.
- **34 regions are listed as struggling** nationwide.
- **The trend lines cover the compared regions only**, so the chart and the
  percentages agree. The 30-day chart shows days, with no prior line.

## Goal

Give each level above Region a page that answers two questions:

- Any PAX: how big is this group, and what is worth celebrating?
- Its leaders: is it growing, and which regions need help?

Today the Nation page is a placeholder. Sector, Territory and Area show
all-time totals and one table, under a "Work in progress" banner.

## Decisions made

| Topic             | Decision                                                              |
| ----------------- | --------------------------------------------------------------------- |
| Audience          | PAX and leaders equally: totals and celebration first, health after   |
| Sections          | Trends and growth, health signals, footprint. No PAX leaderboards     |
| Time period       | Last 12 months by default, with quick buttons for other periods       |
| Naming regions    | Growing and struggling regions are both named, to every signed-in PAX |
| Struggling rule   | Posts down, gone quiet, few FNGs, Q load on too few PAX               |
| Growth percentage | Like-for-like, with newer regions labelled                            |
| Data source       | New sections are DuckDB only                                          |
| Rollout           | One release                                                           |

## What the data showed

Measured with read-only queries on BigQuery, whose events stop on Dec 3, 2026.
Recheck on the DuckDB release in step 1.

1. **Regions joining PAX Vault look like growth.** Posts are up 14.5% over 12
   months if everything counts, and 9.3% counting regions with any prior-year
   data. For the 214 regions logging throughout, it is **1.5%**. So a region
   must have logged a workout in the _first 30 days_ of the prior period to
   count. This is stricter than "has data in both periods".
2. **A few attendance counts are impossible.** 21 workouts claim more than 500
   PAX, one of them 6,865,883. The largest real attendance list is 202. These
   swamp any chart or total that sums `pax_count`.
3. **Some workouts are dated in the future**, up to the year 3034. An all-time
   chart would stretch to that year.
4. **Second and third F are thinly logged**: about 1,300 and 4,500 of 203,566
   workouts in 12 months. They get counts, not a chart.
5. **About 350 of 574 active regions log workouts here.** The Nation page should
   say so, or its totals will be read as all of F3.

## Page layout

The four pages share one layout. Only the scope and child table change.

1. **Header**: breadcrumb, name, parent link, and the time buttons:
   `30 days`, `90 days`, `6 months`, `Year to date`, `12 months`, `All time`.
   The choice lives in the URL, so links can be shared.
2. **Headline numbers**: posts, unique PAX, active PAX, unique Qs, FNGs and
   workouts. Each shows its change from the prior period, except active PAX
   (always the last 30 days). `Year to date` compares with the same dates last
   year. `All time` shows no change.
3. **Trends**: one chart that switches between posts, unique PAX, unique Qs and
   FNGs, with the prior period as a faint line.
4. **Celebrate**: fastest-growing regions, regions new to PAX Vault, new AOs.
5. **Child table**: sortable, with a change column. Every name links to its page
   and keeps the selected period.

   | Page      | Table rows                                                |
   | --------- | --------------------------------------------------------- |
   | Nation    | Sectors                                                   |
   | Sector    | Territories, then Areas                                   |
   | Territory | Areas, plus regions that sit directly under the Territory |
   | Area      | Regions                                                   |

6. **Footprint**: active regions and AOs, workouts by day of the week, top
   workout types, and 1st, 2nd and 3rd F counts. Nation adds the share of active
   regions that log here.
7. **Health**: struggling regions with the reasons for each, PAX counts by
   Kotter status (as of today), and the share of new PAX who came back.

Kotter shows **counts only**. Names stay on the Region page.

## Definitions

**Struggling signals** always use the last 12 months, so changing the time
button never changes who is listed. The page states each reason in plain words.

| Signal     | Rule                                                          | Regions today |
| ---------- | ------------------------------------------------------------- | ------------- |
| Posts down | Down 20% or more like-for-like                                | 30            |
| Gone quiet | Logged in the past 24 months, but nothing in the last 30 days | 24            |
| Q load     | Three PAX led half or more of the workouts                    | 53            |
| Few FNGs   | Fewer than 2 FNGs per 100 workouts                            | 4             |

- Q load and Few FNGs apply only to regions with 50 or more workouts, so tiny
  samples are not flagged.
- **Proposed:** Posts down or Gone quiet puts a region on the struggling list.
  Q load and Few FNGs appear as extra reasons, but do not list a region alone.
  If any single signal were enough, about 97 of 355 regions would be listed.
- Gone quiet reads "No workouts logged since <date>", because the region may
  still be meeting and just not logging.

**Other terms**

- **New to PAX Vault**: no workouts before the current period. Regions that
  started partway through the prior period show "Partial history" instead of a
  percentage.
- **New AO**: its first workout falls in the period, and its region is not new.
- **New PAX who came back**: PAX whose first recorded post is in the period, in
  a region with full history, and who posted again within 30 days. Anyone whose
  first post was under 30 days ago is left out. FNGs are stored only as a count
  per workout, so this is an estimate and is labelled that way.

## Build steps

One branch from the latest `staging`, one PR, one commit per step.

1. **Check speed and data first.** Run the Nation queries against a DuckDB
   release within the 1 GB memory limit. Target: under 3 seconds uncached. If it
   misses, pre-aggregate by region and week in the release before building the
   UI. Re-run the numbers above.
2. **Shared date ranges.** Replace the five copies of `buildRangeDates` with one
   `src/lib/dateRange.ts` that also returns the prior period. Add the new ranges
   to `pageFilter.tsx`. Region, AO and PAX pages keep their all-time default.
3. **Data fixes in `duckdb-stats.ts`.** When `pax_count` is over 500, use the
   attendance list length instead. This also corrects Region and AO totals.
   Ignore future-dated workouts on these four pages.
4. **Queries.** Add `src/lib/bq/org-page.ts`, which takes a scope (nation, sector,
   territory or area) and a period. Add a `stats_nation` capability with its
   flag, and loaders that use the existing release-aware cache.
5. **Shared components** in `src/components/org/`, one per section above. They
   replace the Sector and Area summary, chart and breakdown cards.
6. **Pages.** Rebuild all four, remove the "Work in progress" banners, and add a
   Nation link to the navbar. Nothing links there now except breadcrumbs.
7. **Docs.** Update `CHANGELOG.md`, `src/lib/changelog.ts`, `.env.example`, the
   BigQuery notes and the DuckDB operations guide.

**On the BigQuery fallback**, Sector, Territory and Area keep today's totals and
tables and hide the new sections. Nation shows the existing "unavailable" card.

## Testing

- Extend `services.native.test.ts` with fixtures for: a new region, a
  partial-history region, a quiet region, a 6-million-PAX workout, a future date,
  a region directly under a Territory, and each struggling signal at its
  threshold.
- Unit-test every range and its prior period, including January and leap years.
- Check that an Area's workouts, posts and FNGs equal the sum of its Regions.
  Unique PAX will not add up, because PAX post in more than one region.
- Add all four pages to the Playwright smoke test.
- Look at each page on phone and desktop, in light and dark.

## Not included

- PAX leaderboards at these levels.
- The hidden chart on the Region page.
- Alerts, exports, or leader-only views.

## Risks

- **Public struggling list.** Regions may object to being named. The rules are
  in one place and the section can be removed without touching the rest.
- **Nation query size.** 777,446 workouts and 5.6 million attendance rows. Step 1
  settles this before any UI work.
- **One large PR.** Reviewing commit by commit keeps it manageable.
- **Stale fallback.** BigQuery's `pv_events` has not refreshed since Dec 3. It is
  a separate issue, but the fallback is out of date until it is fixed.
