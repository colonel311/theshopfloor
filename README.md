# The Shop Floor

*Embrace the reds.*

A mobile-first factory simulation. You run a small plant that makes generic armored sci-fi trooper kits. The floor job is to meet the build schedule. Later zooms show what "just make more" cost.

This repo is at v0.1: a static TypeScript and Vite app with a Canvas floor, DOM shell, and animated belts from mold to pack to ship. Game mechanics are not in this build.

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

Hard constraints, the zoom ladder, and the decision log are in [ROADMAP.md](ROADMAP.md). Builder rules are in [AGENTS.md](AGENTS.md).
