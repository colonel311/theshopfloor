# The Shop Floor — Project Roadmap

*Embrace the reds.*

A browser-playable factory simulation/management game built on lean manufacturing and cost-accounting concepts, presented in plain English. A player who knows none of the terminology can succeed; a player who does know it gets the itch scratched.

**Status:** Design locked for the first build. No code yet.
**Next step:** v0.1 / PR 1 — project setup with animated conveyor belts, then stop for review.
**First playable target:** one complete first month, polished, in 5–10 minutes of play.

---

## How to read this roadmap

- Milestones are sequential. **Do not start a milestone until the previous milestone's acceptance gate passes.**
- Each milestone is built in small PRs, one at a time, with a review stop between PRs. AI builder usage is limited; scope discipline is a feature.
- "In scope" is a commitment. "Out of scope" and "Parked" are equally binding — parked ideas go here, not in code.
- Design decisions are recorded in the Decision Log at the bottom. If a decision changes, update the log and the affected milestone in the same PR.
- Numbers in this roadmap (times, costs, rates) are starting targets for balancing, not promises. Playtesting tunes them.

---

## Design pillars

These do not change without an explicit design decision recorded in the log.

1. **Plain English first, real terms later.** The player lives through a problem, fixes it, and only later does a review name the concept (bottleneck, setup loss, contribution margin, absorption, WIP, variance). No tutorial lectures. No jargon on the main screen in month one.
2. **The belts are the interface.** Fixed production line, no layout building. A starved belt, a backed-up belt, sprues diverting to scrap, boxes stacking at shipping — the player diagnoses the plant by watching flow before opening any report.
3. **The game assigns the problem, never the solution.** External factors — customer requirements, market opportunities, crises — are randomly assigned per game. The player chooses the response and owns the tradeoff. Every problem has at least three viable responses that bill different parts of the scorecard.
4. **Batching and sequencing are the heart.** Long runs minimize changeovers but bury cash in inventory and make orders late. Small batches keep flow but setup loss eats the machine. Sequencing similar kits and protecting the bottleneck is the skill.
5. **Zooming out is progression.** Daily → weekly → monthly → company decision tiers. Zooming out gives macro influence (pricing, product mix, capital, customers) but requires good systems and habits underneath. Managers are fixed salary who can only hold a tier if the system is sound — never a "+10% speed" buff.
6. **Zooming back in has real cost.** Undoing management layers costs cash (severance/rehiring), people (morale/churn), and opportunity (macro moves expire while you are in the weeds), scaled by layers dismantled. Never forbid it; price it.
7. **Granularity is relative to tier.** You see your team and one level lower, no more. Daily: named operators. Weekly: shift leads. Monthly: department managers. Company: advisors. The org chart is the camera.
8. **Embrace the reds.** Red metrics are information, not shame and not a fail state. The ritual: what's red, why, what's the countermeasure, who owns it, by when, did it work. The board sets the target; the player chooses the path. The board intervenes only when reds are ignored or plans keep missing. Some plants cannot be saved; a run can end without a hard game-over slap.
9. **Balanced scorecard scoring.** Money (cash/profit), Customers (on-time delivery/order fill), Operations (scrap, changeover loss, inventory health), People & Systems (cross-training, manager coverage, standard-work maturity). Red or green only, no amber. No winning by stuffing inventory, starving quality, or burning out the crew.
10. **Agency with a recommended default.** First time a problem type appears, a plain UI hint recommends a sensible response with a one-line why. Never lock the choice. Advisors and corporate politics arrive in later builds; politics scales with tier.

## Hard constraints

- Static browser game, **mobile-first**: portrait, one-handed thumb play, large touch targets, bottom-anchored primary actions, glanceable HUD. Desktop works as a centered phone-width column. No server, account, login, third-party API, or scraping.
- No borrowed IP. Generic armored sci-fi trooper miniatures only — no existing franchise names, factions, iconography, or trade dress.
- No layout/belt building, no multiplayer, no content treadmill, no daily manual logging.
- Deterministic seeded RNG; runs reproducible and shareable by seed. Save to localStorage.
- Deployable as a static link; playable within 30 seconds of clicking. Readable from a screenshot/GIF.
- Simulation is data-driven: industries, products, stations, recipes, and events are data, not hard-coded logic. This is what makes verticalization, diversification, and prestige possible later without a rewrite.
- Cash, inventory, and profit must reconcile. An accountant will check.

## Core loop (all versions)

1. **Plan** at your current tier: batch size, production sequence, staffing/overtime, purchasing, and (later) pricing, product mix, capital.
2. **Watch** the period simulate in compressed time on the factory floor: queues, changeovers, scrap, shipments, late orders.
3. **Review** in plain English: cash, profit, inventory, scorecard reds/greens. Embrace the reds; commit a countermeasure.
4. **Zoom** when systems and managers can hold the lower tier — or pay to zoom back in when they cannot.

## Concept curriculum

Concepts are experienced first and named later, in reviews and playbook unlocks.

| Player experiences (plain English) | Term unlocked later | First appears |
|---|---|---|
| Orders pile up before one station while others wait | Bottleneck / constraint | Month 1 |
| Switching kits eats machine time | Setup / changeover loss | Month 1 |
| Big batches look efficient but cash disappears into stock | Inventory carrying cost, cash conversion | Month 1 |
| A busy month that somehow lost money | Fixed vs. variable cost, contribution margin | Month 1 review |
| Making units nobody ordered to "absorb" overhead | Absorption costing trap | Months 2–3 |
| Everyone busy, nothing shipping | Local efficiency vs. system throughput, WIP | Months 2–3 |
| Rush orders wreck the schedule | Expediting, sequence discipline | Months 2–3 |
| Cheaper resin, more scrap | Price vs. usage variance | Q2 |
| The premium kit earns less per machine-hour | Contribution per bottleneck hour, product mix | Q2–Q3 |
| Small batches become viable after faster changeovers | SMED, pull production | Q3 |
| Departments defend budgets and promise what ops can't build | Corporate politics, local optimization | v1.2 |

---

## Milestones

### v0.1 — Project setup (PR 1)

**Goal:** A deployed skeleton that already looks like a place.

In scope:
- [ ] TypeScript + Vite static app; Canvas 2D floor, DOM panels
- [ ] Repo structure: `src/sim`, `src/render`, `src/ui`, `src/data`, `tests/`, `docs/`
- [ ] README (what it is, how to run, pillars), AGENTS.md (builder rules), this ROADMAP.md at repo root
- [ ] Placeholder floor: molding machine → pack station → shipping, visibly animated conveyor belts
- [ ] Vitest set up with a passing smoke test; production build succeeds; static deploy configured (GitHub Pages or equivalent)

Out of scope: all game mechanics.

**Acceptance gate:** `npm run dev` works, build passes, deployed link loads, belts move. Stop for review.

*Education focus: project scaffolding, directing an AI builder in small slices.*

### v0.2 — Simulation core (PR 2)

**Goal:** Honest numbers before pretty pictures.

In scope:
- [ ] Pure simulation module, no rendering dependencies; deterministic seeded RNG
- [ ] State: cash, resin inventory, WIP, finished goods, orders with due dates/prices, crew, machine
- [ ] Mechanics: cycle time, batch size, changeover loss, scrap/yield, shipping, late orders
- [ ] Accounting: fixed vs. variable costs, contribution per kit, inventory valuation; cash/profit/inventory reconcile every period
- [ ] Unit tests: determinism (same seed + decisions = same outcome), batching/changeover math, accounting tie-out over a simulated month
- [ ] Debug readout UI only

Out of scope: floor rendering polish, events, zoom tiers.

**Acceptance gate:** Headless test simulates a month; numbers tie out; tests pass. Stop for review.

*Education focus: game state, simulation tick, seeded randomness, testable design.*

### v0.3 — The floor (PR 3)

**Goal:** The belts become the interface.

In scope:
- [ ] Canvas factory floor: stations, animated belts, queues/WIP piles, scrap bin, shipping stack
- [ ] Visual diagnosis: starved vs. backed-up belts readable at a glance; red/green station states
- [ ] Planning panel: batch size, production sequence, overtime, material purchase
- [ ] Watch-the-period playback with pause and speed controls (~60–90 seconds per week)
- [ ] Plain-English period review: cash, profit, inventory, late orders

Out of scope: external-factor events, managers/zoom, scorecard.

**Acceptance gate:** A screenshot explains the game. A new player can run a week without instructions. Stop for review.

*Education focus: Canvas animation, rendering state without owning it, game feel.*

### v0.4 — External factor + agency (PR 4)

**Goal:** The outside world complicates the plant; the player chooses the response.

In scope:
- [ ] Event system driven by data definitions; random assignment by seed
- [ ] Curated first-month pool of three events:
  - Retailer packaging requirement (pack station splits out)
  - Distributor wants a second kit (changeovers/sequencing switch on)
  - Quality returns crisis (QC/rework loop appears)
- [ ] At least three viable responses per event, each billing a different scorecard lens (overtime / buy / outsource / negotiate / refuse patterns)
- [ ] Plain-hint recommendation the first time a problem type appears, with one-line why; choice never locked
- [ ] Consequences appear physically on the floor (new station, second kit on belts, rework loop)

Out of scope: larger event pool, advisors/politics.

**Acceptance gate:** Each event path is playable end-to-end and produces a visibly different plant and scorecard. Stop for review.

*Education focus: data-driven content, event systems, choice/consequence design.*

### v0.5 — Playable first month (PR 5) — MVP

**Goal:** One complete loop, polished. This is the first public demo.

In scope:
- [ ] System/habit choice (standard work, visual board, cross-training, preventive maintenance patterns)
- [ ] Promote/hire a shift lead; unlock daily → weekly zoom-out when the system can hold the floor
- [ ] Zoom back in with cash/people/opportunity cost, scaled by layer
- [ ] Balanced scorecard: Money, Customers, Operations, People & Systems — red/green only
- [ ] Month-end P&L review in plain English; board sets next month's target; player chooses the path
- [ ] First concept unlocks in the review (name what the player already lived)
- [ ] Save/load via localStorage; restart with new seed; shareable seed
- [ ] Start screen that teaches by doing: one machine, one kit, belts moving, first order due

Out of scope: months 2–12, advisors, prestige, verticalization.

**Acceptance gate:** A full first month plays start to finish in 5–10 minutes, ends with a review a non-accountant understands and an accountant respects, and replays differently by seed. Stop for playtest.

*Education focus: progression systems, UI for reports, save data, balancing a complete loop.*

### v0.6 — Polish, balance, demo

**Goal:** Make the first month worth showing a reviewer for 60 seconds.

In scope:
- [ ] Playtest fixes; balance pass on cycle/changeover/scrap/order economics
- [ ] Visual polish: floor readability, juice on shipping/scrap/changeover, mobile-first portrait layout verified at phone viewport; desktop as centered column
- [ ] README with screenshot/GIF, how to play, design pillars, live demo link
- [ ] Accessibility basics: colorblind-safe red/green alternatives (icons/labels, not color alone), keyboard-accessible panels
- [ ] Optional simple sound cues with mute; no audio dependency for comprehension

**Acceptance gate:** A first-time player finishes month one without help and can explain why they made or lost money.

### v0.7 — Months 2–3: weekly tier depth

**Goal:** The weekly game earns its zoom level.

In scope:
- [ ] Expanded event pool (requirements, opportunities, crises) — target 9–12 events, all data-defined
- [ ] More kits and product-mix pressure; sequence discipline and expediting costs
- [ ] Purchasing depth: resin price movement, bulk discounts vs. carrying cost, stockout risk
- [ ] Crew depth at weekly granularity: shift leads as named people, crew capability/morale beneath them
- [ ] Absorption-costing trap becomes playable; variance language unlocks in reviews
- [ ] Board targets each month; first board warning if reds are ignored or plans keep missing

**Acceptance gate:** Three-month runs diverge meaningfully by seed and by player choices; no single dominant strategy.

### v0.8 — Q2–Q3: monthly tier and managers

**Goal:** Month-end becomes the game; the floor runs on systems.

In scope:
- [ ] Department managers as your team; granularity shifts to managers + shift capacity
- [ ] Pricing decisions and product-mix management (contribution per bottleneck hour)
- [ ] Capital decisions: second machine, faster changeovers (SMED path), QC automation — each with fixed-cost consequences
- [ ] Maintenance and reliability; breakdowns reveal fake systems
- [ ] Board intervention escalation: warning → constraints (spending/hiring freezes, forced reporting) → imposed boss
- [ ] Countermeasure tracking: red → plan → owner → date → check; plans judged by results

**Acceptance gate:** A player can spend a month at monthly tier and feel both the macro influence and the risk of weak systems below.

### v0.9 — Q4: seasonality and year-end

**Goal:** The year has a shape and an ending.

In scope:
- [ ] Seasonal demand (holiday rush, launch windows, convention spike patterns)
- [ ] Inventory build-ahead decisions under cash pressure
- [ ] Year-end close: full P&L, scorecard year review, concept playbook summary
- [ ] Exit/prestige gate: sell, continue, or enter a new industry (prestige itself lands in v2.0)
- [ ] Unsavable-plant endings handled with dignity: what was learned, not a hard game-over

**Acceptance gate:** A 12-month run completes with a coherent year story and a scorecard the player can argue with.

### v1.0 — Full 12-month miniatures year

**Goal:** The complete first-industry game.

In scope:
- [ ] All four quarters balanced as one arc; difficulty and event pacing tuned
- [ ] Full concept curriculum unlockable through play
- [ ] Replayability: seeds, event draws, board targets, multiple viable strategies
- [ ] Public demo polish: landing/README/GIF, shareable seed links

**Acceptance gate:** Two different players, same seed, tell two different factory stories — both recognizably lean/cost-accounting stories.

### v1.1 — Verticalize within miniatures

**Goal:** Own more of the chain; inherit its problems.

Candidate stages, added one at a time as external factors/opportunities:
- [ ] Paints and bases line
- [ ] In-house mold-making (tooling cost, lead time, amortization)
- [ ] Packaging/print in-house
- [ ] Distribution/retail channel (margin vs. service burden)
- [ ] Resin supply/compounding (input price vs. quality variance)

Each stage must add a new constraint and a new accounting truth, not just +revenue.

**Acceptance gate:** Vertical moves are sometimes wrong, and the scorecard proves it.

### v1.2 — Advisors and corporate politics

**Goal:** The higher you go, the more politics you manage. (Parked until now by design.)

In scope:
- [ ] Named advisors (operations, finance, sales) with competing biases replacing plain hints at higher tiers
- [ ] Department budget defense, empire-building, sales promising what ops cannot build, finance pushing absorption
- [ ] Recommendation quality depends on advisor incentives and the systems beneath them
- [ ] Player skill shifts from solving problems to judging advice

**Acceptance gate:** Players can articulate *why* an advisor recommended something — and when to overrule them.

### v2.0 — Prestige: second industry

**Goal:** Start from zero with only what you learned.

In scope:
- [ ] Second industry as a data pack (candidate industries to be decided; must reuse the sim engine with new stations/products/events)
- [ ] Prestige carryover: unlocked vocabulary/playbook and player competence only — no cash, machines, or multiplier
- [ ] Industry-specific external-factor pool; same pillars, different constraint flavor

**Acceptance gate:** A veteran player is visibly better in industry two *because they understand flow and cost*, not because numbers carried over.

### Later — Diversification and portfolio play

- [ ] Multiple industries owned simultaneously; capital allocation between them
- [ ] Company-tier granularity: advisors as your team, industries as scorecard lines
- [ ] Additional industries as data packs, each teaching a new constraint family
- [ ] Long-run meta: build a portfolio, sell divisions, choose where your attention compounds

---

## External-factor pool growth

Events are content, added as data over development time. Every event must: present a problem or opportunity (never a prescribed solution), offer at least three viable responses, bill different scorecard lenses, and teach or test a concept.

| Stage | Pool | Examples |
|---|---|---|
| Month 1 (v0.4) | 3 curated | Packaging requirement, second-kit request, quality returns |
| Months 2–3 (v0.7) | 9–12 | Rush order, resin price spike, key operator quits, retailer audit, bulk discount temptation, machine breakdown |
| Q2–Q3 (v0.8) | 18+ | Competitor launch, viral kit demand, supplier quality drift, wage pressure, lender covenant, convention deadline |
| Q4+ (v0.9) | Seasonal set | Holiday surge, returns wave, year-end inventory audit, board strategy review |
| v1.1+ | Vertical set | Tooling delay, paint supply shortage, retail chargebacks, distributor terms renegotiation |

## Balancing targets

- First 30 seconds: belts moving, first order visible, first decision obvious.
- First month: 5–10 minutes. Full year target: 60–120 minutes across sessions, saveable anytime.
- A reasonable first-time player finishes month one in the black or near it, with at least one red they understand.
- Inventory trap must be reachable by greed, not by accident: long batches feel good before they hurt.
- Zooming out should feel like relief earned by systems, not a menu unlock.
- No dominant strategy: batching, pricing, and event responses must each have a counter-case the scorecard enforces.

## Architecture principles

- `src/sim` is pure and deterministic; rendering never mutates sim state.
- Content is data: kits, stations, recipes, events, industries. New content should rarely require new engine code.
- Every number shown to the player traces to sim state; reviews explain, they do not invent.
- Save format is versioned; old saves either migrate or fail gracefully with a clear message.
- Tests guard the accounting: cash, inventory, and profit reconcile in every simulated period.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Scope creep into a full tycoon game before month one is fun | Milestone gates; parked list; one PR at a time |
| Accounting correctness undermines the premise | Sim tests tie out cash/inventory/profit; plain-English reviews generated from real state |
| Visuals too plain to demo, or polish eats the budget | Belts/queues as the visual language from PR 1; polish milestone is v0.6, after fun is proven |
| Random events feel like punishment | Events assign problems with agency, never forced losses; curated early pool |
| Jargon creeps into the main screen | Plain-English rule in AGENTS.md; terms only as review unlocks |
| Borrowed-IP resemblance | Generic troopers, original names/art, no franchise trade dress |

## Parked ideas

Not scheduled. Revisit only through a design decision in the log.

- Advisors with competing biases and corporate politics (scheduled tentatively as v1.2)
- Layout/belt building (rejected for this game; fixed line is a pillar)
- Multiplayer, leaderboards, accounts, cloud saves
- Sound design beyond simple cues
- Additional industries beyond the second (candidates undecided)
- Mod support / custom event packs

## Open questions

- Kit names and visual identity for the generic trooper line
- Art direction: flat vector, pixel, or illustrated floor
- Second industry choice for prestige (v2.0)
- How deep pricing strategy goes before it distracts from batching/sequencing
- Session structure for the full year: chapter breaks by quarter vs. continuous

## Decision log

| Date | Decision |
|---|---|
| 2026-12-25 | Simulation/management toy; lean + cost accounting, plain English first, terms unlock later |
| 2026-12-25 | Small factory; first industry is generic space-marine-type plastic miniatures; diversify/verticalize long-term |
| 2026-12-25 | Hybrid loop: plan → watch → review the P&L |
| 2026-12-25 | Zoom-out progression daily → weekly → monthly; managers + systems unlock tiers; zoom-in costs cash/people/opportunity, scaled by layer |
| 2026-12-25 | Heart decision: batch sizes and production sequence |
| 2026-12-25 | Start simple (one machine, one kit); complexity added by external factors — mix of requirements, opportunities, crises |
| 2026-12-25 | External factors randomly assigned per game; player agency over solutions; plain-hint recommendation first time; event pool expands over development |
| 2026-12-25 | Fixed line, moving conveyor belts as interface; manage flow, not layout |
| 2026-12-25 | 12-month company year; balanced scorecard, red/green only |
| 2026-12-25 | Embrace the reds: board sets target, player chooses path; intervention for ignored reds/missed plans; some plants cannot be saved |
| 2026-12-25 | People granularity: your team and one level lower, relative to tier |
| 2026-12-25 | Advisors/corporate politics parked for later builds; politics scales with tier |
| 2026-12-25 | Working title: **The Shop Floor** — *Embrace the reds* |
| 2026-12-25 | First build target: playable first month (v0.5), via PRs 1–5 with review stops |
| 2026-12-25 | Mobile game: mobile-first portrait design, one-handed thumb play; desktop secondary |
