# The Shop Floor — Project Roadmap

*Embrace the reds.*

A mobile-first factory simulation/management game built on lean manufacturing and cost accounting. The player starts on the floor, where the job is simple to state and hard to do: **meet the build schedule**. As systems and managers let them zoom out — day, week, month, quarter, year — new choices and new information appear, and the player discovers what "just make more" actually cost.

A player who knows none of the terminology can succeed. A player who does know it gets the itch scratched.

**Status:** Vision revised 2026-12-25 after playtesting the first-month demo; latest and greatest as of that date, including the persistent-system architecture. Design below supersedes the earlier roadmap where they conflict.
**First playable target:** one complete first month at floor/weekly zoom — four weekly build schedules, one external factor, no financial reveal — in a single phone frame, no scrolling.

---

## The vision in one paragraph

The shop floor does not prioritize orders and does not see money. It sees a build schedule, a pace, people, material, scrap, and piles. So at daily and weekly zoom, that is all the player sees and all they choose: staffing, pace, maintenance, overtime, sequence, how much to make against the schedule and the month backlog behind it. Underneath, the full factory — sales, purchasing, finance, maintenance, customers, suppliers, the board — is simulated at all times, with a true double-entry ledger — standard cost, variances, absorption, P&L, cash flow — and tracks every dollar the player cannot see. Play wrong and the game silently starves you: deliveries shrink, overtime stops working, maintenance gets deferred. No explanation, because the floor wouldn't get one. Only when the player actually earns the management zoom — systems and managers holding the tiers below — does the P&L appear, and the player goes: *oh shoot, there's a lot to think about besides just make more.* Month-end alone reveals nothing; the reveal is gated by zoom level, not by calendar. That reveal, repeated at every zoom level, is the game.

---

## How to read this roadmap

- Milestones (**v0.1** … **v2.0**) stay sequential. **Do not start a milestone until the previous milestone's acceptance gate passes.**
- Within each milestone, work ships as **lettered slices** (**v0.3a**, **v0.3b**, …): **one small PR**, **one goal**, **short acceptance gate**, then a review stop. See [KNOWN_BUGS.md](./KNOWN_BUGS.md) for open playtest/ledger items mapped to slices.
- **Review rule:** One slice per PR. If a slice gate fails, **one fix pass** on that slice. Leftover minor issues **log into a later slice** in [KNOWN_BUGS.md](./KNOWN_BUGS.md), not repeated rework on the same slice. **Ledger/accounting identity breaks are never deferred.** Any bug deferred to a later slice is logged in `docs/KNOWN_BUGS.md`; the slice that fixes it **removes** the entry.
- "In scope" is a commitment. "Out of scope" and "Parked" are equally binding — parked ideas go here, not in code.
- Design decisions are recorded in the Decision Log at the bottom. If a decision changes, update the log and the affected milestone in the same PR.
- Numbers in this roadmap are starting targets for balancing, not promises. Playtesting tunes them.

---

## Design pillars

These do not change without an explicit design decision recorded in the log.

1. **The full factory exists at all times.** Sales, purchasing, finance, maintenance, HR, customers, suppliers, the board — the whole business is simulated from day one, making decisions and absorbing consequences, whether or not the player has unlocked the knowledge of it. Zoom levels unlock *visibility and responsibility*, never existence: nothing spawns when you promote, you just finally see what was always there and inherit its state. Every floor action impacts the entire business from day one; a prestige player knows this and plays the floor differently because of it, while a new player discovers it zoom by zoom. Other functions act on their own policies and incentives (sales promises, finance constrains, purchasing orders), which is where schedule changes, short deliveries, and silent starvation actually come from — simulated causes, not scripted events. Their decisions are logged so the management reveal can show who did what, when, and what it cost.
3. **Choices and information match the zoom level.** The defining rule. Each tier shows only the choices that tier actually owns and only the information that tier actually sees. Higher-tier choices are never exposed early — not even greyed out. If you are not at that zoom, the choice does not exist on screen. (Playtest failures that taught this: batch size with one kit, order priority on the floor, money at daily zoom.)
3. **The floor meets the build schedule.** Daily/weekly play has no order priority, no customer allocation, no pricing. The schedule says make/ship this much this week; the floor's job is pace. The **month backlog** is visible behind the current week — future schedule stacks that entice building ahead, which is sometimes right and sometimes the absorption trap.
4. **Money is tracked, not shown — until you hit that zoom level.** A true double-entry ledger runs underneath from day one (see Hidden Engine). None of it is visible at daily/weekly zoom, and month-end by itself reveals nothing. The P&L, variances, balance sheet, and cash flow statement appear only when the player unlocks monthly/management zoom, in plain English first, real terms named as unlocks.
5. **Silent starvation.** Bad play runs cash lean, and the floor feels it physically before anyone explains it: resin deliveries arrive smaller or later, overtime stops working, maintenance is deferred and the machine smokes, system investments become unavailable. No dollar amounts, no "insufficient funds." The physical signals are the signal, and recovery comes from playing better — ship the schedule, stop building ahead — not from reading a warning.
6. **Visual management.** The player knows what to do by looking, without reading. Everything in one phone frame, zero scrolling, minimal words, icon-and-number labels. Pace is shown by motion and by a pace marker against the schedule (ahead green, behind red — present state, never a forecast of the outcome). Clean grid, generous spacing, nothing clipping or overlapping; a still screenshot shows who is ahead or behind, motion shows how fast.
7. **Plain English first, real terms later.** The player lives through a problem, fixes it, and only later does a review name the concept (bottleneck, setup loss, variance, absorption, cash conversion). No tutorial lectures. No jargon on the floor.
8. **The belts are the interface.** Fixed production line, no layout building. Starved belt, backed-up belt, scrap diverting, boxes stacking, warehouse filling — the player diagnoses the plant by watching flow.
9. **The game assigns the problem, never the solution.** External factors — customer requirements, market opportunities, crises — are randomly assigned per game. The player chooses the response and owns the tradeoff. Every problem has multiple viable responses that bill different parts of the scorecard. A plain hint may recommend the first time; the choice is never locked.
10. **Batching and sequencing are the heart — once there is something to batch.** Long runs minimize changeovers but bury cash in inventory; small batches keep flow but setup loss eats the machine. The control appears only when a second kit makes the decision real.
11. **Each zoom level is a different place.** Responsibility has a visual world: Day = the factory floor; Week = the scheduling board / lead's station overlooking the floor; Month = the manager's office, floor distant through glass; Quarter = the boardroom; Year = the company/portfolio view. Zooming changes the scene, not just the panels — the player feels the responsibility shift. **Zooming out is progression; zooming back in has real cost.** Day → week → month → quarter → year. Managers and systems unlock each tier; a manager can only hold a tier if the system underneath is sound — never a "+10% speed" buff. Undoing layers costs cash, people/morale, and missed opportunity, scaled by layer. Never forbid it; price it.
12. **Granularity is relative to tier.** You see your team and one level lower, no more. Daily: named operators. Weekly: shift leads. Monthly: department managers. Quarterly/yearly: advisors. The org chart is the camera.
13. **Embrace the reds — relative to your zoom.** Red is information, not shame and not a fail state. Every red carries its cause *as far as your zoom can see it*: known causes show icon, count, and the fix; causes above your level show only the physical symptom (short delivery, overtime unavailable, schedule suddenly taller) with an "above my level" marker and no upstream explanation. What's red, why (if you're privy), what's the countermeasure, who owns it, by when, did it work. Ignoring a red is allowed and sometimes optimal, but it accrues downstream impact — backlog, morale, wear, variances, board attention — surfacing later at the zoom that owns it. The board sets the target; the player chooses the path. The board intervenes only when reds are ignored or plans keep missing. Some plants cannot be saved; a run can end without a hard game-over slap.
14. **Balanced scorecard, measured at longer intervals as you zoom out.** Money, Customers, Operations, People & Systems — red or green only, no amber. Daily/weekly signals are pace and physical state; the scorecard itself is measured monthly, reviewed with the board quarterly, and judged yearly. No winning by stuffing inventory, starving quality, or burning out the crew.
15. **Always optimal, never perfect.** There is no right answer to min/max. For any given state — seed, schedule shape, backlog, cash, crew, machine wear — there is a locally optimal response, but it is never perfect: every choice bills something, variability guarantees a red somewhere even under strong play, and the optimum moves as conditions change. Building ahead is right before a tall week with healthy cash and wrong when cash is lean; overtime protects the schedule once and destroys it as a habit. The skill is reading the state and re-optimizing, not finding the strategy. No dominant strategy across seeds; no perfect month.
16. **Agency and pacing.** Decisions are not forced early. The first weeks can run untouched while the player learns the floor by watching. Outcomes are not exposed in advance — no exact projections, no recommended-answer hints beyond a first-time plain hint. Interventions are optional and cost something.

## The zoom ladder

The core design table. Every screen and control must justify itself against the row the player is on.

| Zoom | You are (scene) | You see | You choose | You do NOT see/choose |
|---|---|---|---|---|
| **Day** | On the floor (factory floor) | Belts, queues, pace vs. schedule, people, hopper, scrap, machine state | Move people, machine pace, maintenance, overtime tonight | Orders, customers, money, pricing; rework vs. scrap (**v0.4c** visible routing) |
| **Week** | Shift lead / scheduler (scheduling board overlooking the floor) | This week's build schedule, month backlog stacks, backlog carried in, stock piles, warehouse space | How much to make vs. schedule (build ahead or not), sequence/run length (2+ kits), material refill quantity, overtime plan, system/shift-lead investment | Order priority, allocation, prices, costs, cash |
| **Month** | Plant manager (manager's office) | **The reveal — only upon reaching this zoom:** P&L, variances to standard, absorption, balance sheet, cash flow statement, scorecard, board target | Countermeasure plan, staffing levels, purchasing policy, product emphasis begins | Daily station detail (your managers hold it) |
| **Quarter** | Operations leadership (boardroom) | Scorecard trend, capacity, customer/channel picture, capital options | Pricing, product mix, capital, capacity, vertical moves | Weekly scheduling detail |
| **Year** | Company (portfolio view) | Full-year P&L and scorecard, board review, portfolio | Sell / continue / prestige into a new industry; later, capital allocation across industries | Everything below, unless you pay to zoom back in |

**Idle and sessions:** The full game is multi-session, pick up and put down. The plant can idle for a duration the player sets; risk scales with duration, and systems/managers flatten the risk curve rather than granting permission. What happens when something goes wrong mid-idle is an open design question (see Open Questions) — to be decided before the idle milestone, not improvised in code.

## The persistent system: one factory, always running

The backend is a single persistent simulation of the entire business. It does not start when the player unlocks a zoom, pause when they zoom in, or reset when they promote. The player's zoom is a window and a job description laid over the same running factory.

**Actors, live from day one** — each with state, a policy, and incentives; each making decisions the player may only feel as symptoms:

| Actor | Decides (whether or not you can see it) | Floor feels it as |
|---|---|---|
| Sales | Customer commitments, schedule/backlog shape, promises | Taller stacks, second-kit requests, schedule surges |
| Purchasing | Resin orders, supplier choice, reorder timing | Deliveries arriving, short, or late |
| Finance | Payables timing, credit, cash guardrails | Short deliveries, deferred maintenance, overtime denied |
| Maintenance | Preventive vs. reactive work, deferrals | Machine wear, smoke, breakdowns |
| HR / crew | Hiring, morale, availability, churn | Tired faces, missing hands, quits |
| Customers | Orders, payment on terms, service reaction | Backlog shape, (later) revenue quality |
| Suppliers | Lead time, quality, terms | Material timing and scrap drift |
| Board | Targets, attention, intervention | Red weeks noticed; later, constraints |

**Persistence rules:**

- **One state, many projections.** There is exactly one simulated business. Every zoom's screen is a filtered projection of it; authority widens with zoom, the underlying state and rules never change.
- **Causality is logged.** Every actor decision and floor event is recorded with cause and timestamp in a decision/event log tied to the ledger. Symptoms at low zoom trace to decisions at higher zoom; the management reveal replays that chain ("Finance held the supplier payment in week 3 because cash was in the warehouse").
- **Consequences compound.** Ignored reds, build-ahead piles, overtime habits, and deferred maintenance keep accruing in actor state and the ledger until addressed — at whatever zoom finally owns them.
- **Saves persist the whole business:** actor state, ledger, subledgers, decision log, and scorecard history — not just the player's current screen. Idle time advances the same persistent system under actor policies and player-set systems.
- **Prestige resets the business, not the player.** A new industry is a new persistent factory with its own actors and books; what carries over is the player's knowledge that the whole system was always running — so their day-one floor decisions are already business decisions.

## Hard constraints

- Static browser game, **mobile-first**: portrait, one-handed thumb play, large touch targets, glanceable HUD, **one fixed frame, zero scrolling** at phone sizes. Desktop works as a centered phone-width column. No server, account, login, third-party API, or scraping.
- No borrowed IP. Generic armored sci-fi trooper miniatures only — no existing franchise names, factions, iconography, or trade dress.
- No layout/belt building, no multiplayer, no content treadmill, no daily manual logging.
- Deterministic seeded RNG; runs reproducible and shareable by seed. Save to localStorage.
- Deployable as a static link; playable within 30 seconds of clicking. Readable from a screenshot/GIF.
- Simulation is data-driven: industries, products, stations, recipes, standards, and events are data, not hard-coded logic. This is what makes verticalization, diversification, and prestige possible later without a rewrite.
- The accounting must reconcile: inventory rollforward, variance closure, profit-to-cash bridge. An accountant will check.

## Core loop (all versions)

1. **Plan** at your current zoom, with only that zoom's choices.
2. **Watch** the period run on the floor: pace against schedule, queues, changeovers, scrap, shipments, piles growing or shrinking.
3. **Review** at the interval that matches the zoom: physical state weekly, P&L and scorecard monthly, board quarterly, year-end annually. Embrace the reds; commit a countermeasure.
4. **Zoom** when systems and managers can hold the lower tier — or pay to zoom back in when they cannot.

## The hidden engine: a true accounting ledger

Runs from the first week, invisible until the player reaches monthly/management zoom. Not a cost model that approximates statements — an actual double-entry general ledger from which the statements are derived:

- **Chart of accounts:** cash, accounts receivable, raw/WIP/finished inventory, prepaid expenses, fixed assets and accumulated depreciation; accounts payable, accrued payroll, debt; equity and retained earnings; revenue, COGS at standard, each variance account, overhead pools and absorption clearing, operating expenses.
- **Journal entries, debits = credits, for every event:** material receipt and issue, labor incurred and applied, overhead incurred and absorbed, completion to finished goods, shipment and sale, collections, supplier payments, payroll, rent, depreciation, standard revisions/revaluation, period close.
- **Subledgers** for inventory, receivables, and payables that reconcile to their control accounts.
- **Derived statements:** trial balance; income statement (manufacturing P&L with variance lines); balance sheet (assets = liabilities + equity, always); cash flow statement (operating/investing/financing) tying to the change in cash. Period close rolls P&L to retained earnings.
- **Verification:** every journal balances; trial balance balances; balance sheet balances; cash flow ties; statements tie to ledger — checked in tests every period, across seeds and strategies.

- **Standard cost per kit:** direct material (quantity × standard price), direct labor (standard hours × rate), variable overhead, fixed overhead absorbed at a predetermined rate on normal capacity. Raw/WIP/finished inventory carried at standard.
- **Variances:** material price, material usage (scrap/yield), labor rate (overtime premium), labor efficiency (pace, staffing, changeovers), variable overhead spending/efficiency, fixed overhead spending and **volume/absorption variance** — building ahead over-absorbs and flatters profit. That is the trap, and it must be mechanically real, not scripted.
- **P&L:** revenue, COGS at standard, variances closed to COGS, gross margin, operating expenses, operating profit. Month-end shows paper profit vs. kits actually sold explicitly.
- **Cash flow, separate from profit:** receivables on terms, payables on terms, payroll/rent timing, inventory build consuming cash. Month-end bridges profit → receivables → inventory → payables → cash visually.
- **Silent starvation** (pillar 4) is driven by actual cash position, with physical symptoms only, and must be recoverable through better play.

### The accounting engine is a body of work, not a feature

This is a first-class workstream tracked across the whole game, on par with the floor simulation — not a report bolted on at month-end. Every physical event on the floor (a cycle run, a scrap bin filled, an overtime hour, a changeover, a delivery received, a kit shipped) posts to the engine as it happens, so that when the player finally reaches management zoom, the statements they see are the true accumulated consequence of everything they did, drillable back to the floor events that caused it. The engine grows in depth as the player zooms out; it is never rebuilt, only extended.

**What it must capture from day one (even while invisible):**

- **Standard cost card per kit:** bill of material, routing (standard labor hours and machine hours per station), variable overhead rate, fixed overhead absorbed at a predetermined rate on normal capacity. Standards are data, versioned, and revisable at higher zooms (standard revisions create their own variance/revaluation entries, never silent restatement). **The first industry deliberately has a single material input (resin)** — one BOM line keeps material price/usage variance clean and teachable. The cost-card structure supports multi-line BOMs from the start, but larger BOMs (multiple inputs, mix/yield variance, component substitution, purchased subassemblies) are prestige/verticalization depth, introduced when a new industry's products actually have them.
- **Actuals at event grain:** material issued and scrapped/reworked by cause, labor hours by type (regular, overtime premium, idle, changeover, rework), machine hours and downtime by cause, overhead actually incurred by pool, kits completed/shipped, deliveries received and paid, payroll and fixed costs by due date.
- **Variance taxonomy, complete:** material price and usage; labor rate and efficiency; variable overhead spending and efficiency; fixed overhead spending and volume/absorption; plus, as scope grows, mix and yield variances (multiple kits/inputs), scrap and rework as named sub-variances, and changeover/setup loss as a named efficiency driver. Variances are favorable/unfavorable, signed, and close to COGS (with inventory proration only if a later milestone explicitly adopts it).
- **Inventory at standard:** raw, WIP (with completion state), and finished goods roll forward every period; build-ahead visibly converts cash and absorbed overhead into finished-goods value.
- **Manufacturing P&L:** revenue, COGS at standard, variance lines by type, gross margin, operating expenses, operating profit — by month first, later by kit, customer/channel, and plant/division as zoom and verticalization allow.
- **Cash flow and balance sheet, separate from profit:** receivables and payables with terms and aging, payroll/rent/debt timing, inventory investment, capex and depreciation, cash conversion cycle. Profit-to-cash bridge every close.
- **Audit trail:** every variance and P&L line drills down to the floor events that produced it (this scrap spike, those overtime hours, that build-ahead week). The management reveal teaches from the player's own history, not generic text.

**Workstream tracker — depth by milestone:**

| Milestone | Accounting depth added | Gate evidence |
|---|---|---|
| v0.2 | Standard cost card, event-grain actuals, core variances (material price/usage, labor rate/efficiency, overhead spending/volume), inventory at standard, P&L, cash flow | Headless month ties out: inventory rollforward, variance closure, profit-to-cash bridge; strategy probes (build-ahead flatters profit/starves cash) |
| v0.3–v0.4 | Floor events post live; scrap/rework/changeover sub-variances; silent-starvation thresholds from real cash | Every visible floor action traces to a posting; starvation symptoms reconcile to cash position |
| v0.5 | Period close in the ledger (statements derived, still hidden); month-end at floor/weekly zoom stays physical — no reveal | Close reconciles; zero financial information leaks below management zoom |
| v0.7 | Multi-kit mix/yield variances; purchasing price variance depth; backlog/build-ahead inventory analysis | Mix decisions show up as mix variance, not noise |
| v0.8 | **Management reveal:** statements surface at monthly zoom — variance bridge, absorption effect, balance sheet, cash flow statement, drilldown to floor events; standard revisions/revaluation; capex/depreciation; departmental pools/budgets; contribution per bottleneck hour | Non-accountant understands it; accountant respects it; statements tie to the ledger exactly |
| v0.9–v1.0 | Year-end close, audit/returns adjustments, full-year variance and cash story | 12-month statements reconcile end to end |
| v1.1 | Transfer pricing / intercompany between vertical stages; channel/customer P&L | Vertical moves can be proven wrong by their own P&L |
| v1.2 | Budget defense data: departmental budgets vs. actuals feeding advisor politics | Advisors argue from real variances |
| v2.0+ | Larger-BOM products: multi-input cost cards, mix/yield/substitution variances; multi-industry consolidation, capital allocation, division P&Ls | Portfolio view reconciles to plant books; BOM depth proven on prestige industry |

**Rules for the workstream:**

- No accounting shortcut that breaks an identity, ever. If a mechanic can't post cleanly, the mechanic changes.
- New floor mechanics ship with their postings and variance mapping in the same PR — accounting debt is not deferred.
- Golden-scenario tests: fixed seeds with known decisions produce known variances/P&L/cash; regressions fail the build.
- The reveal UI may simplify language, never numbers. Plain English labels map 1:1 to real lines.

## Concept curriculum

Concepts are experienced first and named later, in reviews and playbook unlocks.

| Player experiences (plain English) | Term unlocked later | First appears |
|---|---|---|
| Behind pace; one station is the constraint | Bottleneck, takt/pace | Week 1 |
| The month backlog tempts building ahead; warehouse fills | Inventory, build-ahead tradeoff | Month 1 |
| Hit every schedule, made more than ever — cash is gone | Absorption costing trap, profit ≠ cash | Month 1 review |
| Scrap bin and overtime show up as named misses vs. standard | Usage variance, labor rate variance | Month 1 review |
| Switching kits eats machine time | Setup / changeover loss | Second kit |
| Everyone busy, nothing shipping | Local efficiency vs. system throughput, WIP | Months 2–3 |
| Cheaper resin, more scrap | Price vs. usage variance | Q2 |
| The premium kit earns less per machine-hour | Contribution per bottleneck hour, product mix | Q2–Q3 |
| Small batches become viable after faster changeovers | SMED, pull production | Q3 |
| Departments defend budgets; sales promises what ops can't build | Corporate politics, local optimization | v1.2 |

---

## Milestones

### v0.1 — Project setup (PR 1)

**Goal:** A deployed skeleton that already looks like a place.

In scope:
- [ ] TypeScript + Vite static app; Canvas 2D floor, DOM panels
- [ ] Repo structure: `src/sim`, `src/render`, `src/ui`, `src/data`, `tests/`, `docs/`
- [ ] README (what it is, how to run, pillars), AGENTS.md (builder rules incl. the zoom rule), this ROADMAP.md at repo root
- [ ] Placeholder floor: molding machine → pack station → shipping, visibly animated conveyor belts, clean grid, no clipping at phone size
- [ ] Vitest set up with a passing smoke test; production build succeeds; static deploy configured

Out of scope: all game mechanics.

**Acceptance gate:** `npm run dev` works, build passes, deployed link loads, belts move, one phone frame, zero scrolling. Stop for review.

*Education focus: project scaffolding, directing an AI builder in small slices.*

### v0.2 — Simulation + accounting core (PR 2)

**Goal:** Honest numbers before pretty pictures — including the numbers the player can't see.

In scope:
- [ ] Pure simulation module, no rendering dependencies; deterministic seeded RNG
- [ ] State: build schedule + month backlog, resin/WIP/finished inventory, crew, machine, cash, receivables, payables
- [ ] Persistent-system actors from day one (Sales, Purchasing, Finance, Maintenance, HR, Customers, Suppliers, Board) as policy-driven decision-makers with a causal decision/event log; symptoms trace to actor decisions
- [ ] Mechanics: cycle time, pace, changeover loss (dormant with one kit), scrap/yield, shipping against schedule, backlog carryover, build-ahead banking into future weeks
- [ ] Full standard-costing engine: standard cost card, all variances incl. absorption/volume, P&L, cash flow; identities reconcile every period
- [ ] Silent-starvation state derived from cash position, exposed to the sim as physical constraints only
- [ ] Unit tests: determinism, schedule/backlog math, accounting tie-out over a simulated month, strategy probes (greedy build-ahead = paper profit up/cash down; schedule-true = solvent; scrap/overtime-heavy = variances red)
- [ ] Debug readout UI only (debug may show money; the game may not)

Out of scope: floor rendering polish, events, zoom tiers.

**Acceptance gate:** Headless test simulates a month; schedule, inventory, variances, P&L, and cash all tie out; strategy probes behave as designed. Stop for review.

*Education focus: game state, simulation tick, seeded randomness, testable design.*

### v0.3 — The floor: visual management

**Goal:** Pace you can read at a glance, in one frame, with no words doing the work.

Ship as slices **v0.3a → v0.3b → v0.3c**. Open playtest items: [KNOWN_BUGS.md](./KNOWN_BUGS.md).

Out of scope for the v0.3 milestone: external-factor events, managers/zoom, scorecard, any financial reveal, **visible rework-vs-scrap routing** (slice **v0.4c**; a placeholder bias control may remain until then).

**Milestone acceptance gate:** All v0.3 slices pass their gates. Screenshot explains ahead/behind pace; new player runs a week without instructions or scrolling; nothing clips at 390×844 and 390×758.

#### v0.3a — Floor baseline (PR #3 slice) — delivered `838cb45`

**Goal:** Drawn floor, pace, backlog, floor-tap choices, people, playback, four-week playthrough, physical weekly review.

In scope:
- [x] Canvas factory floor on a clean grid: stations, animated belts, queues/WIP, scrap bin, shipping, warehouse
- [x] Build-schedule target stack with pace marker; month backlog horizon (ghost weeks, backlog red, build-ahead into next week)
- [x] Daily choices by tapping the floor: move people, machine pace, maintenance, overtime tonight
- [x] Weekly choices: make quantity vs schedule, resin refill quantity, overtime plan
- [x] No money, orders, or higher-zoom choices on these screens
- [x] Watch-the-week playback; weekly review in physical terms only

**Acceptance gate:** Slice gate from playtest pass 2 at `838cb45`. Stop for review before **v0.3b**.

#### v0.3b — Working choices

**Goal:** Floor and weekly choices behave consistently; menus dismiss; week 3 review copy correct.

In scope:
- [ ] Overtime tonight respects weekly OT plan off
- [ ] Resin-only or OT-only changes do not carry a stale make target
- [ ] Make target adjusts down and up; current-week schedule stack shows tap affordance
- [ ] Choice menu closes on week end and empty-floor tap
- [ ] Week 3 review continue label reads Next week until month-end flow

**Acceptance gate:** [KNOWN_BUGS.md](./KNOWN_BUGS.md) items 1–5 removed. Stop for review.

#### v0.3c — Readable floor

**Goal:** deslop-ui on the floor and choice menus; plain labels.

In scope:
- [ ] Build-ahead banking readable on next week's ghost stack
- [ ] Workers do not cover Mold / Pack labels
- [ ] Plain English labels (no OT, WH, abbreviated make capacity)
- [ ] No nested borders in floor choice menus

**Acceptance gate:** [KNOWN_BUGS.md](./KNOWN_BUGS.md) items 6–9 removed. v0.3 milestone gate passes.

*Education focus: Canvas animation, rendering state without owning it, game feel.*

### v0.4 — External factor + agency

**Goal:** The outside world complicates the plant; the player chooses the response.

Ship as slices **v0.4a → v0.4d**.

#### v0.4a — Event system + packaging requirement

**Goal:** Data-driven events and actor decisions; first curated event path (pack station splits).

In scope:
- [ ] Event system driven by data and persistent actors; seed-random assignment
- [ ] Retailer packaging requirement playable end-to-end; multiple viable responses; consequences on the floor

**Acceptance gate:** Packaging path playable; plain-hint first time; choice never locked. Stop for review.

#### v0.4b — Second kit + changeovers

**Goal:** Distributor second-kit event; sequencing and batch control appear.

In scope:
- [ ] Second kit in data; changeover loss live; weekly sequence/run length choices

**Acceptance gate:** Second-kit path playable; visible changeover impact. Stop for review.

#### v0.4c — Quality returns + rework loop + visible rework vs scrap

**Goal:** QC/rework loop on the floor; rework vs scrap is visible routing, not a hidden bias.

In scope:
- [ ] Quality returns crisis event path
- [ ] Visible rework loop vs scrap bin routing (removes [KNOWN_BUGS.md](./KNOWN_BUGS.md) item 10)

**Acceptance gate:** Rework and scrap paths readable on the floor; item 10 removed. Stop for review.

#### v0.4d — Silent-starvation symptoms

**Goal:** Physical symptoms follow cash position under greedy vs schedule-true play.

In scope:
- [ ] Starvation constraints wired to ledger cash; no dollar UI at floor/weekly zoom

**Acceptance gate:** Greedy build-ahead starves physically; schedule-true stays solvent. v0.4 milestone gate passes.

*Education focus: data-driven content, event systems, choice/consequence design.*

### v0.5 — Playable first month (MVP)

**Goal:** One complete first month at floor/weekly zoom — first public demo without financial reveal.

Ship as slices **v0.5a → v0.5d**.

#### v0.5a — Day vs week scenes + zoom transition

**Goal:** Factory floor vs scheduling board; clear zoom between them.

**Acceptance gate:** Day and week feel like different places; transition readable. Stop for review.

#### v0.5b — System/habit + shift lead + zoom-back price

**Goal:** Optional system investment and shift-lead promotion; zoom out when the system holds; zoom back in costs something physical.

**Acceptance gate:** Zoom-out progression and zoom-back cost are playable without money UI. Stop for review.

#### v0.5c — Physical month-end

**Goal:** Month-end at floor/weekly zoom stays physical only; ledger closes silently.

In scope:
- [ ] Four weekly schedules with backlog horizon; weeks 1–2 runnable untouched
- [ ] Month-end: schedule, backlog, scrap, people, next month stacks — no P&L on screen

**Acceptance gate:** Full month completes in one phone frame, zero scrolling; no financial information on screen; ledger reconciles underneath. Stop for review.

#### v0.5d — Save, seed, shareable seed

**Goal:** localStorage save/load; restart with new seed; shareable seed.

**Acceptance gate:** Save round-trip and shared seed reproduce the same month. v0.5 milestone gate passes.

*Education focus: progression systems, UI for reports, save data, balancing a complete loop.*

### v0.6 — Polish, balance, demo

**Goal:** First month worth showing for 60 seconds; accounting edge cases closed.

Ship as slices **v0.6a → v0.6e**.

#### v0.6a — Parked ledger follow-ups

**Goal:** Close parked accounting items from Project store `internal/parked-accounting-followups.md`.

In scope:
- [ ] Per-kit fixed overhead rounding in costing (or documented acceptance)
- [ ] Payroll and variable overhead rounding tests assert amounts

**Acceptance gate:** Parked ledger rows removed from [KNOWN_BUGS.md](./KNOWN_BUGS.md). Stop for review.

#### v0.6b — Balance pass

**Goal:** Pace, changeover, scrap, schedule economics, starvation thresholds; resin MOQ favorable PPV/cash behavior.

**Acceptance gate:** Playtest balance within roadmap targets; accounting identities hold. Stop for review.

#### v0.6c — Visual polish

**Goal:** Floor readability, motion on ship/scrap/changeover; 390×844 and centered desktop column.

**Acceptance gate:** Phone frame verified; no clipping. Stop for review.

#### v0.6d — Accessibility + optional sound

**Goal:** Red/green not color-alone; keyboard-accessible panels; optional muteable cues.

**Acceptance gate:** Colorblind-safe pace/score cues; sound not required to play. Stop for review.

#### v0.6e — README and demo

**Goal:** Screenshot/GIF, how to play, pillars, live demo link.

**Acceptance gate:** First-time player finishes month one without help (post-reveal when that exists). v0.6 milestone gate passes.

### v0.7 — Months 2–3: weekly tier depth

**Goal:** The weekly game earns its zoom level. One feature per slice.

#### v0.7a — Expanded event pool

Target 9–12 data-defined events (requirements, opportunities, crises).

**Acceptance gate:** New events playable; data-only additions where possible. Stop for review.

#### v0.7b — More kits + sequence discipline

Schedule volatility and backlog as the weekly skill.

**Acceptance gate:** Multi-kit sequencing matters; no dominant batch strategy. Stop for review.

#### v0.7c — Purchasing depth (physical weekly)

Quantities, lead time, stockout risk; price/terms stay hidden until month-end zoom.

**Acceptance gate:** Stockouts and refills felt on the floor/weekly UI only. Stop for review.

#### v0.7d — Crew depth + shift leads

Named shift leads; capability/morale beneath weekly granularity.

**Acceptance gate:** Crew choices change weekly outcomes visibly. Stop for review.

#### v0.7e — Board targets + first warning

Monthly board targets; warning if reds ignored or plans keep missing.

**Acceptance gate:** Three-month runs diverge by seed and choices. v0.7 milestone gate passes.

### v0.8 — Q2–Q3: monthly/quarterly tiers and managers

**Goal:** Month-end becomes the game; quarterly choices unlock.

#### v0.8a — Managers + financial reveal + scenes

Managers visible; monthly office and quarterly boardroom scenes; P&L, variances, BS, CF with decision log drill-down.

**Acceptance gate:** Financial reveal explains earlier floor symptoms. Stop for review.

#### v0.8b — Monthly/quarterly choices

Pricing, mix, purchasing policy, capital — each at its zoom only.

**Acceptance gate:** Choices obey zoom rule; fixed-cost consequences show at management zoom. Stop for review.

#### v0.8c — Maintenance/reliability + breakdowns

Breakdowns reveal weak systems.

**Acceptance gate:** Breakdown loop playable. Stop for review.

#### v0.8d — Board intervention escalation

Warning → constraints → imposed boss.

**Acceptance gate:** Escalation path playable. Stop for review.

#### v0.8e — Countermeasure tracking

Red → plan → owner → date → check; judged by results.

**Acceptance gate:** Countermeasure loop closes reds over a quarter. Stop for review.

#### v0.8f — Multi-session idle

Player-set idle duration and risk scaling (design decided before slice starts).

**Acceptance gate:** Idle choice changes risk without breaking one-frame UI. v0.8 milestone gate passes.

### v0.9 — Q4: seasonality and year-end

#### v0.9a — Seasonal demand

Holiday, launch, convention patterns as schedule/backlog shape.

#### v0.9b — Build-ahead under cash (monthly visibility)

Inventory build-ahead with money visible at monthly zoom.

#### v0.9c — Year-end close + exit gate

P&L, cash flow, scorecard year, playbook; sell/continue/new industry gate (prestige in v2.0).

#### v0.9d — Unsavable endings

Dignified endings: what was learned, not hard game-over.

**Milestone acceptance gate:** 12-month run completes with a coherent year story and arguable scorecard.

### v1.0 — Full 12-month miniatures year

#### v1.0a — Four-quarter arc balance

Difficulty and event pacing tuned across the year.

#### v1.0b — Concept curriculum

Full curriculum unlockable through play.

#### v1.0c — Replayability

Seeds, events, board targets, multiple viable strategies.

#### v1.0d — Public demo polish

Landing/README/GIF, shareable seed links.

**Milestone acceptance gate:** Same seed, two players, two factory stories — both lean/cost-accounting stories.

### v1.1 — Verticalize within miniatures

**Goal:** Own more of the chain; each stage one slice.

#### v1.1a — Paints and bases line

#### v1.1b — In-house mold-making

Tooling cost, lead time, amortization.

#### v1.1c — Packaging/print in-house

#### v1.1d — Distribution/retail channel

Margin vs service burden.

#### v1.1e — Resin supply/compounding

Input price vs quality variance.

Each stage adds a new constraint and accounting truth, not just revenue.

**Milestone acceptance gate:** Vertical moves can be wrong; scorecard proves it.

### v1.2 — Advisors and corporate politics

#### v1.2a — Named advisors

Operations, finance, sales with competing biases at higher tiers.

#### v1.2b — Department politics / budget defense

Empire-building, sales vs ops, finance absorption pressure.

#### v1.2c — Recommendation quality

Depends on advisor incentives and systems beneath.

#### v1.2d — Player judges advice

Skill shifts from solving to overruling.

**Milestone acceptance gate:** Player can explain why an advisor recommended something.

### v2.0 — Prestige: second industry

#### v2.0a — Second industry data pack

New stations/products/events/standards on same sim engine.

#### v2.0b — Prestige carryover

Vocabulary/playbook and competence only — no cash or machines.

#### v2.0c — Industry-specific events

Same pillars, different constraint flavor.

**Milestone acceptance gate:** Veteran better in industry two through flow and cost understanding.

### Later — Diversification and portfolio play

- [ ] Multiple industries owned simultaneously; capital allocation between them
- [ ] Company-tier granularity: advisors as your team, industries as scorecard lines
- [ ] Additional industries as data packs, each teaching a new constraint family
- [ ] Long-run meta: build a portfolio, sell divisions, choose where your attention compounds

---

## External-factor pool growth

Events are content, added as data over development time. Every event must: present a problem or opportunity (never a prescribed solution), offer multiple viable responses, bill different scorecard lenses, and teach or test a concept. Event choices must also obey the zoom rule — an event at floor zoom offers floor-level responses.

| Stage | Pool | Examples |
|---|---|---|
| Month 1 (v0.4) | 3 curated | Packaging requirement, second-kit request, quality returns |
| Months 2–3 (v0.7) | 9–12 | Schedule surge, resin shortage, key operator quits, retailer audit, bulk-delivery temptation, machine breakdown |
| Q2–Q3 (v0.8) | 18+ | Competitor launch, viral kit demand, supplier quality drift, wage pressure, lender covenant, convention deadline |
| Q4+ (v0.9) | Seasonal set | Holiday surge, returns wave, year-end inventory audit, board strategy review |
| v1.1+ | Vertical set | Tooling delay, paint supply shortage, retail chargebacks, distributor terms renegotiation |

## Balancing targets

- First 30 seconds: belts moving, schedule stack visible, pace readable, first decision obvious — or safely ignorable.
- First month: 5–10 minutes. Full year: multi-session, saveable anytime, idle at player-set duration.
- A reasonable first-time player finishes month one solvent or near it, with at least one red they understand.
- The build-ahead/absorption trap must be reachable by greed, not by accident: the backlog entices before it hurts.
- Silent starvation must be felt, recoverable, and never arbitrary: symptoms trace to cash, cash traces to choices.
- Zooming out feels like relief earned by systems, not a menu unlock.
- No dominant strategy and no perfect month (pillar 15): pace, batching, build-ahead, pricing, and event responses each have a counter-case the scorecard enforces, and context flips which choice is optimal. Balance verification reports a tradeoff matrix across seeds/strategies, not just solvency.

## Architecture principles

- `src/sim` is pure and deterministic; rendering never mutates sim state. The accounting engine is part of the sim, with its own tests.
- **Full-business simulation, zoom-filtered views:** the sim always runs the whole factory (departments as policy-driven actors, customers, suppliers, board, ledger); each zoom's view-model is a filtered projection of that one state. Unlocking a zoom widens the projection and the player's authority — it never creates systems, resets state, or changes the rules underneath.
- **Zoom rule enforced in UI architecture:** each tier's screen is built from that tier's view-model, which physically does not contain higher-tier data (no money fields in the daily/weekly view-model). Leaks become compile errors, not discipline failures.
- Content is data: kits, stations, recipes, standards, events, industries. New content should rarely require new engine code.
- Every number shown to the player traces to sim state; reviews explain, they do not invent.
- Save format is versioned and persists the whole business (actor state, ledger, subledgers, decision log, scorecard history); old saves either migrate or fail gracefully with a clear message.
- Tests guard the accounting: schedule, inventory, variances, P&L, and cash reconcile in every simulated period.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Scope creep into a full tycoon game before month one is fun | Milestone gates; parked list; one PR at a time |
| Hidden money feels unfair ("the game starved me for no reason") | Physical symptoms are legible and recoverable; management reveal explains every symptom retroactively |
| Accounting correctness undermines the premise | Sim tests tie out schedule/inventory/variances/P&L/cash; reviews generated from real state |
| Visuals clunky, clipping, or vague about pace | Visual-management pillar; clean grid; screenshot gates at phone sizes; pace marker is a first-class element |
| Higher-zoom choices leak into lower screens | View-model separation per tier; zoom audit in every UI PR |
| Random events feel like punishment | Events assign problems with agency, never forced losses; curated early pool; decisions not forced early |
| Jargon creeps onto the floor | Plain-English rule in AGENTS.md; terms only as review unlocks |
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

- Idle escalation: when something goes wrong during a player-set idle, does the plant stop and wait, degrade and report, or escalate to the player? (Decide before v0.8.)
- Exact scorecard cadence per tier beyond the principle in pillar 13
- Kit names and visual identity for the generic trooper line
- Art direction: flat vector, pixel, or illustrated floor
- Second industry choice for prestige (v2.0)
- How deep pricing strategy goes before it distracts from batching/sequencing

## Decision log

| Date | Decision |
|---|---|
| 2026-12-25 | Simulation/management toy; lean + cost accounting, plain English first, terms unlock later |
| 2026-12-25 | Small factory; first industry is generic space-marine-type plastic miniatures; diversify/verticalize long-term |
| 2026-12-25 | Hybrid loop: plan → watch → review the P&L |
| 2026-12-25 | Zoom-out progression day → week → month → quarter → year; managers + systems unlock tiers; zoom-in costs cash/people/opportunity, scaled by layer |
| 2026-12-25 | Heart decision: batch sizes and production sequence — control appears only when a second kit makes it real |
| 2026-12-25 | Start simple (one machine, one kit); complexity added by external factors — mix of requirements, opportunities, crises |
| 2026-12-25 | External factors randomly assigned per game; player agency over solutions; plain-hint recommendation first time; event pool expands over development |
| 2026-12-25 | Fixed line, moving conveyor belts as interface; manage flow, not layout |
| 2026-12-25 | 12-month company year; balanced scorecard, red/green only, measured at longer intervals as zoom increases |
| 2026-12-25 | Embrace the reds: board sets target, player chooses path; intervention for ignored reds/missed plans; some plants cannot be saved |
| 2026-12-25 | People granularity: your team and one level lower, relative to tier |
| 2026-12-25 | Advisors/corporate politics parked for later builds; politics scales with tier |
| 2026-12-25 | Working title: **The Shop Floor** — *Embrace the reds* |
| 2026-12-25 | First build target: playable first month (v0.5), via PRs 1–5 with review stops |
| 2026-12-25 | Mobile game: mobile-first portrait, one-handed thumb play, desktop secondary; one fixed frame, zero scrolling |
| 2026-12-25 | Visual management: player knows what to do by looking; minimal words; pace shown by motion + pace marker; no clipping |
| 2026-12-25 | **Choices and information match the zoom level; higher-tier choices are never exposed early** |
| 2026-12-25 | Daily/weekly: no order priority — the floor meets the build schedule; month backlog visible to entice building ahead |
| 2026-12-25 | Money not exposed at daily/weekly zoom, but fully tracked underneath: standard cost, variances, absorption, P&L, cash flow |
| 2026-12-25 | Silent starvation: lean cash constrains the floor physically, with no financial explanation at lower zoom |
| 2026-12-25 | Full game is multi-session; idle duration player-set, risk scales with it |
| 2026-12-25 | Roadmap redone around this vision; supersedes earlier version |
| 2026-12-25 | Robust manufacturing variance P&L tracked as play happens; accounting engine is a first-class workstream across all milestones |
| 2026-12-25 | First industry has a single material input (resin) to keep variance clean; larger BOMs arrive with prestige industries |
| 2026-12-25 | No P&L reveal until the player hits management zoom — month-end alone reveals nothing |
| 2026-12-25 | Each zoom level has its own visual world (floor → scheduling board → manager's office → boardroom → portfolio) |
| 2026-12-25 | Accounting is a true double-entry ledger in the background: debits/credits, balance sheet, cash flow statement derived from it |
| 2026-12-25 | No right answer to min/max: always a locally optimal response, never a perfect one; optimum is contextual and moves |
| 2026-12-25 | Reds carry zoom-relative causes; upstream reasons show as symptoms only; ignoring a red accrues downstream impact |
| 2026-12-25 | The full factory exists and is simulated at all times; zoom unlocks knowledge/responsibility, not existence; prestige players know day-one actions impact the whole business |
| 2026-12-28 | Milestones ship as **lettered slices** (one slice = one PR, one goal, short gate). Review rule: one fix pass per failed gate; minor leftovers → later slice in `docs/KNOWN_BUGS.md`; ledger breaks never deferred. Fixing slice removes its KNOWN_BUGS entries. **v0.3a** = PR #3 baseline (`838cb45`); **v0.3b/c** = working choices + readable floor. **Visible rework vs scrap** deferred to **v0.4c** (placeholder control may stay until then). Parked ledger follow-ups → **v0.6a**. |
