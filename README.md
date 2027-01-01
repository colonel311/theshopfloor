# The Shop Floor

*Embrace the reds.*

A mobile-first factory simulation. You run a small plant that makes generic armored sci-fi trooper kits. The floor job is to meet the build schedule. Later zooms show what "just make more" cost.

This repo is at **v0.3a** (floor visual management baseline, PR #3): drawn floor, pace, floor-tap choices, four-week playthrough — no money on the default screen. Remaining v0.3 playtest items are in [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md). Open `?debug=1` for the debug readout, which may show cash, variances, P&L, and cash flow.

## Run

```bash
npm install
npm run dev
```

Open the local URL Vite prints. Other commands:

```bash
npm test
npm run build
npm run preview
```

`npm test` runs the headless month: determinism, schedule and backlog math, accounting tie-out, and strategy probes. To inspect the same month in the browser, open the app with `?debug=1` and run a strategy.

## Pillars

1. The full factory exists at all times. Zoom unlocks visibility and responsibility, never existence.
2. Choices and information match the zoom level. Higher-tier choices never appear early.
3. The floor meets the build schedule. No order priority, customers, or pricing at daily or weekly zoom.
4. Money is tracked underneath and hidden until management zoom.
5. Silent starvation. Lean cash shows up as physical symptoms, not dollar warnings.
6. Visual management. One phone frame, zero scrolling, pace readable by looking.
7. Plain English first. Real terms unlock later in reviews.
8. The belts are the interface. Fixed line, no layout building.
9. The game assigns the problem, never the solution.
10. Batching and sequencing matter once a second kit exists.
11. Each zoom level is a different place. Zooming out is progression. Zooming back in has a cost.
12. Granularity is relative to tier. You see your team and one level lower.
13. Embrace the reds, relative to your zoom.
14. Balanced scorecard, red or green only, measured at longer intervals as you zoom out.
15. Always a locally optimal response, never a perfect one.
16. Agency and pacing. Decisions are not forced early.

Hard constraints, the zoom ladder, slices, and the decision log are in [ROADMAP.md](ROADMAP.md). Ledger posting rules: [docs/ACCOUNTING_RULES.md](docs/ACCOUNTING_RULES.md) (systems work and reviews start there; update it in the same PR as posting changes). Open bugs mapped to slices: [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md). Builder rules are in [AGENTS.md](AGENTS.md).
