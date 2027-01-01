# Builder rules

Read [ROADMAP.md](ROADMAP.md) before any change. It is the design source of truth. For ledger posting, read [docs/ACCOUNTING_RULES.md](docs/ACCOUNTING_RULES.md) and update it in the same PR when posting rules change.

## One PR at a time

Build the active milestone only. Stop for review after each PR. Do not start the next milestone until the previous acceptance gate passes. In scope is a commitment. Out of scope and parked items stay out of the code.

If a design question is not answered by ROADMAP.md, stop and ask with multiple-choice options. Do not guess.

## Pillars

These do not change without a Decision Log entry.

1. The full factory exists at all times. Sales, purchasing, finance, maintenance, HR, customers, suppliers, and the board run from day one. Zoom unlocks visibility and responsibility, never existence.
2. Choices and information match the zoom level. This is the defining rule. Each tier shows only the choices that tier owns and only the information that tier sees. Higher-tier choices never appear early, not even greyed out.
3. The floor meets the build schedule. Daily and weekly play has no order priority, customer allocation, or pricing. The month backlog is visible behind the current week.
4. Money is tracked, not shown, until management zoom. A double-entry ledger runs from day one. Month-end at floor or weekly zoom reveals nothing financial.
5. Silent starvation. Lean cash shows up as physical symptoms only. No dollar amounts and no "insufficient funds" at lower zoom.
6. Visual management. The player knows what to do by looking. One phone frame, zero scrolling, minimal words. Pace is motion plus a pace marker. Clean grid, nothing clipping.
7. Plain English first, real terms later. No tutorial lectures. No jargon on the floor.
8. The belts are the interface. Fixed production line. No layout building.
9. The game assigns the problem, never the solution. Every problem has multiple viable responses.
10. Batching and sequencing are the heart once a second kit makes the decision real.
11. Each zoom level is a different place. Day is the floor. Week is the scheduling board. Month is the manager's office. Quarter is the boardroom. Year is the company view. Zooming out is progression. Zooming back in has a real cost.
12. Granularity is relative to tier. You see your team and one level lower.
13. Embrace the reds, relative to zoom. Red is information. Causes show only as far as the current zoom can see.
14. Balanced scorecard, red or green only, no amber. Measured monthly, reviewed quarterly, judged yearly.
15. Always optimal, never perfect. No dominant strategy. No perfect month.
16. Agency and pacing. Decisions are not forced early. Outcomes are not exposed in advance.

## Hard constraints

- Static browser game. Mobile-first portrait. One-handed thumb play. Large touch targets. One fixed frame. Zero scrolling at phone sizes. Desktop is a centered phone-width column.
- No server, account, login, third-party API, or scraping.
- No extra runtime dependencies without Patrick's approval.
- No borrowed IP. Generic armored sci-fi troopers only. No franchise names, factions, iconography, or trade dress.
- No layout or belt building, no multiplayer, no content treadmill, no daily manual logging.
- Deterministic seeded RNG. Save to localStorage. Saves persist the whole business.
- Deployable as a static link. Playable within 30 seconds of opening.
- Simulation is data-driven. Industries, products, stations, recipes, standards, and events are data.
- Accounting must reconcile: inventory rollforward, variance closure, profit-to-cash bridge.

## Architecture

- `src/sim/`: pure deterministic simulation, including the accounting engine. Rendering never mutates sim state.
- `src/render/`: Canvas 2D factory floor. Visibly moving conveyor belts.
- `src/ui/`: DOM panels and reports. Each zoom's view-model physically excludes higher-tier data.
- `src/data/`: industries, kits, stations, recipes, standards, and events.
- One state, many projections. Unlocking a zoom widens the view. It does not create systems or reset the factory.

## Zoom rule

Choices and information match the zoom level. If the player is not at that zoom, the choice does not exist on screen. Floor and weekly zoom show schedule, pace, people, material, scrap, and piles. They do not show money, orders, P&L, or higher-zoom choices.

## deslop-ui

Applies to all DOM panels, menus, and reports.

- Delete text the user does not need to act.
- Plain literal copy. No slogans, cute headings, eyebrow labels, zero-padded numbers, all caps, or separator characters like `a · b`.
- One label per HTML input. Sublabel only for errors.
- Exact action verbs on buttons.
- Minimal borders. Never nested. No colored left accent borders.
- Badges only for exceptions.
- Color only for meaning. Strict red and green. No amber.
- No glows, gradients, pulsing dots, sparkle icons, or emoji UI icons.
- One filled primary button per view.
- Keep main content above the fold.
- Critique and delete more before showing any screen.

## poteto-mode

- Restate the goal and the smallest change that meets it at the start of every task, PR Why, and final report.
- Name the data shape first: `src/sim/` types, `src/data/` schemas, state transitions.
- Bias to deletion and the smallest working diff.
- Keep `src/sim/` pure. Validate at edges.
- Verify against the running artifact, not "it compiles".
- Test behavior, not implementation.
- Sequence work into units that each end in a check.
- Encode lessons in types, tests, and structure.
- Unslop copy and reports. Short, declarative, plain English.

## Delivery

- Every PR opens with an In plain English section; see the template.
- Verify every PR with Vitest, a production build, and live visual inspection.
- Where the milestone gate requires it, check one phone frame and zero scrolling.
- Do not merge. Stop for review.
