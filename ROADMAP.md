# The Shop Floor — Project Roadmap

*Embrace the reds.*

A mobile-first factory simulation/management game built on lean manufacturing and cost accounting. The player starts on the floor, where the job is simple to state and hard to do: **meet the build schedule**. As systems and managers let them zoom out — day, week, month, quarter, year — new choices and new information appear, and the player discovers what "just make more" actually cost.

A player who knows none of the terminology can succeed. A player who does know it gets the itch scratched.

**Status:** Vision revised 2026-12-25 after playtesting the first-month demo; latest and greatest as of that date, including the persistent-system architecture. Design below supersedes the earlier roadmap where they conflict.
**Posting rules:** [docs/ACCOUNTING_RULES.md](docs/ACCOUNTING_RULES.md) is the ledger source of truth; change it in the same PR as any posting change.
**First playable target:** one complete first month at floor/weekly zoom — four weekly build schedules, one external factor, no financial reveal — in a single phone frame, no scrolling.

---

## The vision in one paragraph

The shop floor does not prioritize orders and does not see money. It sees a build schedule, a pace, people, material, scrap, and piles. So at daily and weekly zoom, that is all the player sees and all they choose: staffing, pace, maintenance, overtime, sequence, how much to make against the schedule and the month backlog behind it. Underneath, the full factory — sales, purchasing, finance, maintenance, customers, suppliers, the board — is simulated at all times, with a true double-entry ledger — standard cost, variances, absorption, P&L, cash flow — and tracks every dollar the player cannot see. Play wrong and the game silently starves you: deliveries shrink, overtime stops working, maintenance gets deferred. No explanation, because the floor wouldn't get one. Only when the player actually earns the management zoom — systems and managers holding the tiers below — does the P&L appear, and the player goes: *oh shoot, there's a lot to think about besides just make more.* Month-end alone reveals nothing; the reveal is gated by zoom level, not by calendar. That reveal, repeated at every zoom level, is the game.

---

## How to read this roadmap

- Milestones are sequential. **Do not start a milestone until the previous milestone's acceptance gate passes.**
- Within each milestone, work ships as **lettered slices** (**v0.3a**, **v0.3b**, …): **one small PR**, **one goal**, **short acceptance gate**, then a review stop. See [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) for open playtest/ledger items mapped to slices.
- Each milestone is built in small PRs, one at a time, with a review stop between PRs. AI builder usage is limited; scope discipline is a feature.
- **Review rule:** One slice per PR. If a slice gate fails, **one fix pass** on that slice. Leftover minor issues **log into a later slice** in [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md), not repeated rework on the same slice. **Ledger/accounting identity breaks are never deferred.** Any bug deferred to a later slice is logged in `docs/KNOWN_BUGS.md`; the slice that fixes it **removes** the entry.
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
16. **Agency and pacing.** Decisions are not forced early. The first weeks can run untouched while the player learns the floor by watching. Outcomes are not exposed in advance — no exact projections, no recommended-answer hints beyond a first-time plain hint. Interventions are optional and cost something. Wrong calls should hurt but stay recoverable: agency lives at planning time. Once the week's build schedule is set and the week is running, the week plan is locked — no mid-week tweaks to make target, overtime blocks, or resin orders at floor/weekly zoom. Before committing a make target far below the week's need (below about 60% of due kits), warn with expected shortfall; next week's plan can always correct course.

## The zoom ladder

The core design table. Every screen and control must justify itself against the row the player is on.

| Zoom | You are (scene) | You see | You choose | You do NOT see/choose |
|---|---|---|---|---|
| **Day** | On the floor (factory floor) | Belts, queues, pace vs. schedule, people, hopper, scrap, machine state | Move people, machine pace, maintenance, rework vs. scrap | Orders, customers, money, pricing |
| **Week** | Shift lead / scheduler (scheduling board overlooking the floor) | This week's build schedule, month backlog stacks, backlog carried in, stock piles, warehouse space | How much to make vs. schedule (build ahead or not), sequence/run length (2+ kits), material refill quantity, irreversible overtime week blocks, system/shift-lead investment | Order priority, allocation, prices, costs, cash |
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
- Ledger ties are checked after every simulated day in CI; a failing tie blocks the deploy.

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

### v0.3 — The floor: visual management (PR 3)

**Goal:** Pace you can read at a glance, in one frame, with no words doing the work.

In scope:
- [ ] Canvas factory floor on a clean grid: stations in clear lanes, animated belts with evenly spaced kits, queues/WIP piles, scrap bin, shipping stack, warehouse space
- [ ] Build-schedule target stack with pace marker (ahead green / behind red); month backlog horizon strip (four week-stacks, future weeks ghosted, backlog as red segment, build-ahead visibly filling next week)
- [ ] Daily choices by touching the floor: move people, machine pace, maintenance, overtime, rework vs. scrap — each visibly changes pace within seconds
- [ ] Weekly choices: make-quantity vs. schedule, material refill quantity (no prices), overtime plan; sequence/run length only when a second kit exists
- [ ] No money, orders, or higher-zoom choices anywhere on these screens
- [ ] Watch-the-week playback with pause/speed; weekly review in physical terms only (schedule met/missed, backlog, scrap, people)

Out of scope: external-factor events, managers/zoom, scorecard, any financial reveal.

**Acceptance gate:** A screenshot explains the game and shows ahead/behind pace. A new player runs a week without instructions or scrolling. Nothing clips at 390×844 and 390×758. Stop for review.

Ship as lettered slices **v0.3a → v0.3c** (one slice per PR). Open items: [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md). **Full visible rework-vs-scrap routing** (QC loop, not bias-only) ships in **v0.4c**; a day-level rework-vs-scrap choice may remain until then.

*Education focus: Canvas animation, rendering state without owning it, game feel.*

#### v0.3a — Floor baseline (PR #3 slice) — merged

**Goal:** Drawn floor, pace, backlog, floor-tap choices, people, playback, four-week playthrough, physical weekly review.

**Known gaps (not gate-pass yet):** **build-ahead visibility** on the next week ghost stack — see [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) (#6).

Delivered for review:
- Canvas floor, belts, piles, scrap, shipping, warehouse on a clean grid
- Schedule stack with pace marker; month backlog horizon strip
- Floor-tap daily choices (people, pace, maintenance, rework vs scrap bias); weekly overtime blocks on the schedule board
- Weekly make quantity, resin refill, overtime plan
- Playback and physical weekly review; no money on screen

**Slice acceptance gate:** Playable four-week month at 390×844 and 390×758 without scrolling; pace readable at a glance. Stop for review before **v0.3b**.

#### v0.3b — Working choices

**Status:** Merged at `bfddf15` (PR #4).

**Goal:** Floor and weekly choices behave consistently; menus dismiss; week 3 review copy correct.

In scope:
- [x] Overtime tonight **adds overtime for that day even when the weekly overtime plan is off** (retired in favor of full-week OT blocks; see Decision Log 2026-12-28)
- [x] Resin-only or OT-only changes do not carry a stale make target
- [x] Make target adjusts down and up; current-week schedule stack shows tap affordance
- [x] Choice menu closes on week end and empty-floor tap
- [x] Week 3 review continue label reads Next week until month-end flow

**Slice acceptance gate:** [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) items 1–5 removed. Stop for review.

#### v0.3c — Readable floor

**Goal:** deslop-ui on the floor and choice menus; plain labels.

In scope:
- [x] Build-ahead banking readable on next week's ghost stack
- [x] Workers do not cover Mold / Pack labels
- [x] Plain English labels (no OT, WH, abbreviated make capacity)
- [x] No nested borders in floor choice menus

**Slice acceptance gate:** [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) items 6–9 removed; v0.3 milestone gate passes.

### v0.4 — External factor + agency (PR 4)

**Goal:** The outside world complicates the plant; the player chooses the response.

In scope:
- [ ] Event system driven by data definitions and actor decisions (external factors are things the persistent business does to the floor, not scripted spawns); random assignment by seed
- [ ] Curated first-month pool of three events, arriving after the player has had weeks to learn the floor:
  - Retailer packaging requirement (pack station splits out)
  - Distributor wants a second kit (changeovers/sequencing switch on — batch control appears)
  - Quality returns crisis (QC/rework loop appears)
- [ ] Multiple viable responses per event, each billing a different scorecard lens; plain-hint recommendation first time; choice never locked
- [ ] Consequences appear physically on the floor; silent-starvation symptoms wired to cash position

Out of scope: larger event pool, advisors/politics.

**Acceptance gate:** Each event path is playable end-to-end and produces a visibly different plant. Starvation symptoms appear under greedy play and lift under schedule-true play. Stop for review.

Ship as lettered slices **v0.4a → v0.4d** (one slice per PR).

*Education focus: data-driven content, event systems, choice/consequence design.*

#### v0.4a — Event system + packaging requirement (merged)

Event system and actor-driven assignments; retailer packaging path playable end-to-end.

**Merged:** `main` at `4adb727` (PR #6). **v0.3c** remains open (readable-floor polish; Kiln).

**Slice acceptance gate:** Packaging path playable; plain-hint first time; choice never locked. Stop for review.

#### v0.4b — Second kit + changeovers

Distributor second-kit event; sequencing and batch control appear.

**Base for this slice:** `main` at `4adb727` (v0.4a merged).

**Slice acceptance gate:** Second-kit path playable; visible changeover impact. Stop for review.

#### v0.4c — Quality returns + visible rework vs scrap routing

Quality returns crisis path; rework loop and scrap bin **visible on the floor** (not bias-only). Removes [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) item 11.

**Base for this slice:** `main` at `de3616c` (v0.4b merged).

**Slice acceptance gate:** Rework and scrap paths readable on the floor; item 11 removed. Stop for review.

#### v0.4d — Silent-starvation symptoms

Starvation constraints wired to ledger cash; no dollar UI at floor/weekly zoom. Week-plan lock and shortfall warning at planning time. Inline pack uses the full crew labor pool on the shared line.

**Slice acceptance gate:** Greedy build-ahead starves physically; schedule-true stays solvent; v0.4 milestone gate passes.

### v0.5 — Playable first month (PR 5) — MVP

**Goal:** One complete first month at floor/weekly zoom. This is the first public demo. The reveal is not in it — the player hasn't earned that zoom yet.

In scope:
- [ ] Four weekly build schedules with month backlog horizon; weeks 1–2 runnable untouched
- [ ] Optional system/habit investment and shift-lead promotion (cost shown physically — time/effort — not dollars); daily → weekly zoom-out when the system can hold the floor; zoom back in at a price
- [ ] **Month-end at floor/weekly zoom is physical only:** schedule met/missed, backlog carried, scrap, people, next month's stacks, zoom-out readiness. No P&L reveal — the player has not hit that zoom level. The ledger closes the period silently underneath
- [ ] Day and Week are visibly different scenes (factory floor vs. scheduling board overlooking it) with a clear zoom transition
- [ ] Save/load via localStorage; restart with new seed; shareable seed

Out of scope for v0.5 demo scope: full year story, advisors, prestige industries, verticalization, idle. **Month rollover** (months 2+, demand ramp, save carryforward) is pulled forward from the old “months 2–12” line so players can play past the first month while the **six-week zoom-out progression window** (habits → weekly board → management year) has calendar room to land.

**Shipped ahead of v0.5 text (PR #39):** endless month loop, GAAP period close carryforward, `runEnd` hook field (`null` until v0.9c/v0.9d). See [docs/CALENDAR.md](docs/CALENDAR.md).

**Acceptance gate:** A full first month plays start to finish in one phone frame with zero scrolling; greedy build-ahead play visibly starves the floor while schedule-true play stays solvent; no financial information appears anywhere; the ledger underneath reconciles and is ready for the eventual management reveal. Stop for playtest.

Ship as lettered slices **v0.5a → v0.5d** (one slice per PR).

*Education focus: progression systems, UI for reports, save data, balancing a complete loop.*

#### v0.5a — Day vs week scenes + zoom transition

**Slice acceptance gate:** Day and week feel like different places; transition readable. Stop for review.

#### v0.5b — System/habit + shift lead + zoom-back price

**Status:** Closed unmerged (#12), rebuilding in v0.6.

**Slice acceptance gate:** Zoom-out progression and zoom-back cost are playable without money UI. Stop for review.

#### v0.5c — Physical month-end

Four-week month loop with physical month-end only (no P&L on screen).

**Slice acceptance gate:** Full month in one phone frame, zero scrolling; ledger reconciles underneath. Stop for review.

#### v0.5d — Save, seed, shareable seed

**Slice acceptance gate:** Save round-trip and shared seed reproduce the same month; v0.5 milestone gate passes.

### v0.6 — Polish, balance, demo

**Goal:** Make the first month worth showing a reviewer for 60 seconds.

In scope:
- [ ] Playtest fixes; balance pass on pace/changeover/scrap/schedule economics and starvation thresholds
- [ ] Visual polish: floor readability, juice on shipping/scrap/changeover, pace motion; mobile portrait verified; desktop as centered column
- [ ] README with screenshot/GIF, how to play, design pillars, live demo link
- [ ] Accessibility basics: colorblind-safe red/green alternatives (icons/labels, not color alone), keyboard-accessible panels
- [ ] Optional simple sound cues with mute; no audio dependency for comprehension

**Acceptance gate:** A first-time player finishes month one without help and can explain why they made or lost money — after the reveal, not before.

#### v0.6 execution slices

Forge queue in dependency order (one PR per row). Detail gates for **v0.6a**–**v0.6f** and **Alive pass** below.

| Slice | Goal | Kiln | Notes |
|---|---|---|---|
| Acceptance CI / invariants | Daily `assertLedgerTies`; cent-balanced journals; matrix + fuzz gates (landed **#20** on `main`). | No | Base for all v0.6 forge work. |
| **Zoom-out & crew progression (rebuild)** | Earn daily→weekly zoom via system habits + shift-lead hire; zoom-in costs cash, morale, and idle minutes on the ledger, never equity. | Yes — `#zoom-progress-panel`, week board | Fresh from `main`; **#12** reference only; queued with rest of v0.6. **After** acceptance CI; **before** Kiln motion so DOM hooks exist. |
| Kiln motion / outcome / day clock | Plan-sheet motion, week outcome row, day clock strip (**#18**). | Yes | **Shipped** on `main` at `cce7412` (PR **#18**, 2026-12-31). Plan-sheet forecast Outcome row, hourly day clock strip, playback Normal 1000 / Slow 2000 / Fast 375 ms per game hour. |
| v0.6a — Parked ledger follow-ups | Close [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) ledger rows. | No | |
| v0.6b — Balance pass | Pace/changeover/scrap/schedule economics and starvation thresholds. | No | |
| v0.6c — Visual polish | Floor readability and mobile portrait. | Yes | Includes automatic rule checks (week plan lock, OT blocks, supply lead time). |
| v0.6d — Accessibility + optional sound | Colorblind-safe reds/greens; muteable cues. | No | |
| **Alive pass — bigger live floor** | **Floor option 1 — bigger live floor** (Patrick, 2026-12-31). | Yes — motion, sound, copy | **Shipped** on `main` (PR **#35**, merged **2027-01-01**). Foreman cast and week report card dropped (too generated). **Next visual:** bottleneck zoom + minimap (Kiln). |
| v0.6f — Public demo package | README, screenshot/GIF, live link; v0.6 milestone gate. | No | |

Lettered slices (one PR each):

#### v0.6a — Parked ledger follow-ups

Close items in [docs/KNOWN_BUGS.md](docs/KNOWN_BUGS.md) (ledger rows). Stop for review.

#### v0.6b — Balance pass

Pace/changeover/scrap/schedule economics, starvation thresholds, resin MOQ favorable PPV/cash where applicable. Stop for review.

#### v0.6c — Visual polish

Stop for review.

#### v0.6d — Accessibility + optional sound

Stop for review.

#### Alive pass — bigger live floor

**Status:** **Shipped** — merged to `main` **2027-01-01** (PR **#35**). Kiln denser animated floor from hourly playback (floor option 1, Patrick 2026-12-31). **Next visual slice:** **bottleneck zoom + minimap** (Kiln) — camera focus on the limiting station. **Dropped:** foreman dialog (candidate B) and week report card (candidate C) — too generated for the tone we want.

**Milestone rules:** Golden month **21** unchanged. All Alive sim output is a **read-only projection** of existing state (no new ledger postings, no golden or harness changes).

**Forge sim needs (option 1):** Per-hour **pack pile** at pack (`packPileKits` on `HourTick`) and **bottleneck station** (`mold` \| `pack` \| null from tick status). **`DayTimeline`** exposes **crew split used that day** (`crewAtMold` / `crewAtPack`) so playback can show committed Run-week crew on week day 1 without mutating day-start state. Kiln reads these fields only; no parallel sim.

Stop for review after each Alive slice gate passes.

#### v0.6f — Public demo package

README with screenshot/GIF, how to play, design pillars, live demo link. v0.6 milestone gate passes.

### v0.7 — Months 2–3: weekly tier depth

**Goal:** The weekly game earns its zoom level.

In scope:
- [ ] Expanded event pool (requirements, opportunities, crises) — target 9–12 events, all data-defined
- [ ] More kits; sequence discipline; schedule volatility and backlog management as the weekly skill
- [ ] Purchasing depth at weekly zoom in physical terms (quantities, lead time, stockout risk); price/terms consequences stay in the hidden engine until month-end
- [ ] Crew depth at weekly granularity: shift leads as named people, crew capability/morale beneath them
- [ ] Board targets each month; first board warning if reds are ignored or plans keep missing

**Acceptance gate:** Three-month runs diverge meaningfully by seed and by player choices; no single dominant strategy.

Lettered slices (one PR each): **v0.7a** expanded event pool · **v0.7b** more kits + sequence discipline · **v0.7c** purchasing depth (physical weekly) · **v0.7d** crew depth + shift leads · **v0.7e** board targets + first warning.

#### v0.7c — Purchasing depth (physical weekly)

Quantities, lead time, and stockout risk at weekly zoom; price and terms stay hidden until management zoom. Optional **expedite** (pay to shorten lead) as a future lever: real floor cost, ledger expense/variance, never instant supply. As BOMs grow with **prestige industries**, lead times and reorder points scale with raw-material complexity (multi-input cards), not one-off UI hacks.

### v0.8 — Q2–Q3: monthly/quarterly tiers and managers

**Goal:** Month-end becomes the game; the floor runs on systems. Quarterly choices unlock.

In scope:
- [ ] Department managers as your team — the same actors who have been running their functions all along, now visible and directable; granularity shifts to managers + shift capacity; **monthly zoom unlocks the manager's-office scene and the financial reveal**, including the decision log that explains earlier symptoms — P&L, variances, balance sheet, cash flow statement, plain English first, drillable to floor events; quarterly zoom unlocks the boardroom scene
- [ ] Monthly/quarterly choices unlock at their zoom: pricing, product mix (contribution per bottleneck hour), purchasing policy, capital (second machine, SMED path, QC automation) with fixed-cost consequences
- [ ] Maintenance and reliability; breakdowns reveal fake systems
- [ ] Board intervention escalation: warning → constraints (spending/hiring freezes, forced reporting) → imposed boss
- [ ] Countermeasure tracking: red → plan → owner → date → check; plans judged by results
- [ ] Multi-session structure and player-set idle duration with risk scaling (idle-escalation design decided before this milestone starts)

**Acceptance gate:** A player can spend a quarter at monthly/quarterly zoom and feel both the macro influence and the risk of weak systems below.

Lettered slices — **one PR each:**

#### v0.8a — Managers visible

Department managers (persistent actors) visible and directable; granularity managers + shift capacity.

#### v0.8b — Manager's office scene

Monthly zoom unlocks the manager's-office scene.

#### v0.8c — Financial reveal

P&L, variances, balance sheet, cash flow at monthly zoom; plain English first.

#### v0.8d — Decision-log drill-down

Symptoms drill to actor decisions and floor events.

#### v0.8e — Boardroom scene

Quarterly zoom unlocks the boardroom scene.

#### v0.8f — Pricing

Monthly/quarterly pricing choice at its zoom only.

#### v0.8g — Product mix

Contribution per bottleneck hour; mix choice at its zoom only.

#### v0.8h — Purchasing policy

Purchasing policy choice at its zoom only.

#### v0.8i — Capital

Second machine, SMED path, QC automation; fixed-cost consequences at management zoom.

#### v0.8j — Maintenance and reliability

Breakdowns reveal weak systems.

#### v0.8k — Board intervention escalation

Warning → constraints → imposed boss.

#### v0.8l — Countermeasure tracking

Red → plan → owner → date → check; judged by results.

#### v0.8m — Multi-session idle

Player-set idle duration and risk scaling (design decided before slice starts). v0.8 milestone gate passes.

### v0.9 — Q4: seasonality and year-end

**Goal:** The year has a shape and an ending.

In scope:
- [ ] Seasonal demand (holiday rush, launch windows, convention spike patterns) expressed as schedule/backlog shape
- [ ] Inventory build-ahead decisions under cash pressure, now with monthly money visibility
- [ ] Year-end close: full P&L, cash flow, scorecard year review, concept playbook summary
- [ ] Exit/prestige gate: sell, continue, or enter a new industry (prestige itself lands in v2.0)
- [ ] Unsavable-plant endings handled with dignity: what was learned, not a hard game-over

**Acceptance gate:** A 12-month run completes with a coherent year story and a scorecard the player can argue with.

Lettered slices: **v0.9a** seasonal demand · **v0.9b** build-ahead under cash · **v0.9c** year-end close + exit gate · **v0.9d** unsavable endings.

### v1.0 — Full 12-month miniatures year

**Goal:** The complete first-industry game.

In scope:
- [ ] All four quarters balanced as one arc; difficulty and event pacing tuned
- [ ] Full concept curriculum unlockable through play
- [ ] Replayability: seeds, event draws, board targets, multiple viable strategies
- [ ] Public demo polish: landing/README/GIF, shareable seed links

**Acceptance gate:** Two different players, same seed, tell two different factory stories — both recognizably lean/cost-accounting stories.

Lettered slices: **v1.0a** four-quarter arc balance · **v1.0b** concept curriculum · **v1.0c** replayability · **v1.0d** public demo polish.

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

Lettered slices: **v1.1a** paints/bases · **v1.1b** mold-making · **v1.1c** packaging/print · **v1.1d** distribution/retail · **v1.1e** resin supply/compounding.

### v1.2 — Advisors and corporate politics

**Goal:** The higher you go, the more politics you manage. (Parked until now by design.)

In scope:
- [ ] Named advisors (operations, finance, sales) with competing biases replacing plain hints at higher tiers
- [ ] Department budget defense, empire-building, sales promising what ops cannot build, finance pushing absorption
- [ ] Recommendation quality depends on advisor incentives and the systems beneath them
- [ ] Player skill shifts from solving problems to judging advice

**Acceptance gate:** Players can articulate *why* an advisor recommended something — and when to overrule them (judging advice is the outcome of the milestone, not a separate slice).

Lettered slices: **v1.2a** named advisors · **v1.2b** department politics / budget defense · **v1.2c** recommendation quality.

### v2.0 — Prestige: second industry

**Goal:** Start from zero with only what you learned.

In scope:
- [ ] Second industry as a data pack (candidate industries to be decided; must reuse the sim and accounting engine with new stations/products/events/standards)
- [ ] Prestige carryover: unlocked vocabulary/playbook and player competence only — no cash, machines, or multiplier. The new industry is a new persistent factory; the carryover that matters is knowing the whole business is running from day one
- [ ] Industry-specific external-factor pool; same pillars, different constraint flavor

**Acceptance gate:** A veteran player is visibly better in industry two *because they understand flow and cost*, not because numbers carried over.

Lettered slices: **v2.0a** second industry data pack · **v2.0b** prestige carryover · **v2.0c** industry-specific events.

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
| 2026-12-31 | Playability step 4: eight-tick day timeline decomposition inside `produceDay` (slowdown reasons, playback counters); not a full hourly simulation — golden month unchanged |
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
| 2026-12-28 | Milestones ship as **lettered slices** (one slice = one PR, one goal, short gate). Review rule: one fix pass per failed gate; minor leftovers → later slice in `docs/KNOWN_BUGS.md`; ledger breaks never deferred. Deferred bugs logged in KNOWN_BUGS; fixing slice removes entry. **v0.3a** = PR #3 baseline (`838cb45`); **v0.3b/c** = working choices + readable floor. **Full visible rework-vs-scrap routing** timing → **v0.4c** (day choice remains per zoom ladder). Parked ledger follow-ups → **v0.6a**. |
| 2026-12-28 | **Daily overtime tonight retired.** Overtime is committed on the week plan as full-week (or multi-week) blocks: irreversible until each committed week completes; cash starvation still denies OT (`overtime-denied`). **Crew morale** (0–5, start 5): **-1** on each new block commit (same whether 1 or 2 weeks upfront); **-1** extra surprise penalty when committing back-to-back blocks with no normal OT-free week between; **+1** recovery (max 5) after a normal week without OT, clearing the surprise flag. HR logs morale changes. **v0.3b** merged at `bfddf15`. |
| 2026-12-28 | **OT morale refined (tuning):** `crew.morale` **0–100**, start **100**. `consecutiveOvertimeCommits` / `consecutiveOvertimeWeeks` track back-to-back OT; reset after a normal no-OT week (**+10** recovery, cap 100). Fresh block commit: flat **-5** (same for 1- or 9-week upfront). Repeat commits ramp: quadratic on `consecutiveOvertimeCommits` plus extra weight on multi-week blocks (`OVERTIME_MORALE_TUNING`). Extending a locked block counts as another commit. Example **total morale drop** ordering (same stretch, floor at 0): **1×9 = 5**, **6+3 = 15**, **3×3 = 37**, **9×1 = 100** (floor); **1×2 = 5** vs **2×1 = 10**; **3×3** vs **3×1** = 37 vs 21. Constants in `src/sim/overtimeMorale.ts`. |
| 2026-12-28 | Supply always uses real supplier lead time (no instant resin). Pay-to-expedite may arrive later as an optional weekly/management lever with hidden floor cost posted to the ledger. Raw-material complexity in prestige BOMs drives lead times and reorder points as data, not expedite shortcuts. |
| 2026-12-28 | Week-plan lock at floor/weekly zoom once the week is running (`dayIndex > 0`); shortfall warning when make target is below ~60% of week due. Starvation refreshes from live cash daily; lean/starved blocks new system investments. Inline retail pack counts full-crew labor on the shared line, not only `atPack` headcount. |
| 2026-12-29 | **Overtime draft until Run week:** `PendingOvertimePlan` on the week board; taps stage weeks freely (including clear or shorten) with no sim/ledger/cash/morale/commit-counter effect until **Run week** commits once. After run, irreversible committed blocks unchanged. See `docs/DECISIONS.md`. |
| 2026-12-29 | **Playability step 2 — pack labor + packaging:** Pack labor enforced from day 1; `PendingCrewPlan` crew draft at Run week; event responses locked after run; packaging/schedule tuned in data for week-3 winnability. See `docs/DECISIONS.md`. |
| 2026-12-29 | **Crew starts unassigned:** `CrewState.assigned` false until first Run-week commit; `PendingCrewPlan.atMold` is `null` until staged; unassigned crew do not work. Week 2+ carries committed split as draft. No auto crew staging on packaging pick. Headless week-1 strategy assigns 3/1 for golden month. See `docs/DECISIONS.md`. |
| 2026-12-29 | **Playability step 3 — week-plan forecast:** `forecastWeek` projects staged plan vs week due on a sim copy (expected scrap, no RNG); week-plan strip shows shipped forecast before Run week. See `docs/DECISIONS.md`. |
| 2026-12-31 | **Playability step 4 — hourly clock:** `DayTimeline` / `HourTick` decomposition inside `produceDay`; eight playback ticks per day; slowdown reason statuses; not a full hourly sim (golden month unchanged). See `docs/DECISIONS.md`. |
| 2026-12-31 | **Rounding / absorption (non-GAAP inventory):** Cent residuals flush to the incurred account for the affected cost driver and hit P&L in the period; applied overhead stays at standard × quantity with no conversion variance lines. **Later:** GAAP inventory valuation — Patrick accepted period expensing for now. See `docs/DECISIONS.md`. |
| 2027-01-01 | **Endless calendar months:** Months roll indefinitely; runs end only on v0.9d insolvency or v0.9c fiscal-year sell/prestige (`runEnd`). Month rollover pulled forward for six-week zoom-out window. See `docs/CALENDAR.md`, `docs/DECISIONS.md`. |
| 2026-12-28 | **Quality returns (v0.4c):** Returns queue and rework loop tracked per kit (`returns` / `rework` buckets); floor `scrapBias` shifts rework vs scrap routing once the crisis response is chosen (mold scrap rate unchanged). Tuning in `src/data/events.ts`: `qualityReturnRateFromShip` 0.035, response rework shares 0.78 / 0.22 / 0.55, return-rate multipliers 1.0 / 1.12 / 0.82, `qualityReworkMinutesPerKit` 14, `qualityReworkCapacityPerDay` 36. |
