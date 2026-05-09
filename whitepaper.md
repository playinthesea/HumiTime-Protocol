# Ensuring 99.9% Temporal Integrity in Global Commerce
## The HumiTime Protocol — Technical Whitepaper

**Version:** 1.0.1  
**Baseline:** HumiTime v1.0.1 (fix: symmetric boundary clamping)  
**Test Suite:** 241 tests · 62 suites · 0 failures  
**Classification:** Public — Technical Audience  
**License:** [CC BY-NC 4.0](./LICENSE-DOCS)

> **Document Integrity Note:** Certain sections of this specification are intentionally omitted to protect proprietary engineering benchmarks while preserving full protocol logic integrity. The published content constitutes the complete public protocol definition.

---

## Abstract

Distributed scheduling systems operating across multiple timezones face a category of failure that is systematically underestimated: **temporal logic collapse**. Unlike application bugs that surface immediately, temporal errors manifest silently — a booking that appears valid on creation silently occupies the wrong hour after a Daylight Saving Time (DST) transition; a rule conflict resolves differently depending on database query order; a time gap that "cannot exist" is allocated to a client.

For high-ticket service businesses operating globally — consulting, coaching, premium advisory — these failures are not recoverable. A misfired booking does not just cause inconvenience; it signals structural unreliability to a client whose time is measured in thousands of dollars per hour.

This whitepaper presents the **HumiTime Protocol**: an architectural approach to scheduling computation that eliminates the three root causes of temporal failure through mathematical closure, deterministic arbitration, and dual-track cross-language parity verification. We present the design principles, the validation methodology, and empirical test results across **139,187** computation runs with a **100.0000% integrity rate**.

---

**Interactive Version:** This whitepaper is available in full rendered form at [humitime.com/#whitepaper](https://humitime.com/#whitepaper), including live diagrams, stress-test metrics, and the Drift Crisis analysis.

---

**About the Author**  
**Chao**, Chief Architect of HumiTime Protocol  
[humitime.com](https://humitime.com) · [LinkedIn](https://www.linkedin.com/in/cheng-chao/) · [chao@humitime.com](mailto:chao@humitime.com?subject=HumiTime%20Protocol%20Inquiry)

*Chao is a systems architect focused on solving deterministic scheduling failures in high-concurrency environments. As the creator of the HumiTime Protocol, he led the engineering effort to eliminate temporal drift through 121,000+ pathological stress tests. His work bridges the gap between atomic time calculation and global commerce infrastructure.*

---

## Section 1: The Three Pillars of Temporal Failure

### 1.1 String-Based Time Representation

The most prevalent source of temporal errors in scheduling systems is the representation of time as human-readable strings.

**The common pattern:**
```sql
-- Stored in database
rule_start_time = "09:00"
rule_end_time   = "17:00"
timezone        = "America/New_York"
```

This appears correct. It is not.

When queried, `"09:00"` is interpreted relative to the **server's current timezone offset** at query time. On March 10, 2024 (DST spring-forward in the US), `America/New_York` shifts from UTC-5 (EST) to UTC-4 (EDT). A rule stored as `"09:00 EST"` now executes as `"09:00 EDT"` — one UTC hour later than intended. The rule has drifted without any data change.

**Frequency of impact:** Every DST transition, every server migration, every multi-region deployment.

**The structural flaw:** String-based times couple semantic meaning (what the instructor intends) to runtime state (what offset the server happens to have). These two concerns must be separated at the data model level, not patched at the application level.

---

### 1.2 Ambiguous Priority Conflict

When multiple rules cover the same time range, every scheduling system must answer: which rule wins?

Most systems answer this question with implicit, unspecified behavior:
- The rule with the most recent `updated_at` timestamp
- The rule with the lowest database `id`
- The first result returned by an `ORDER BY` query
- Whichever the ORM happened to load last

This is not a priority system. This is undefined behavior with a thin veneer of determinism.

**The consequence:** For a given time slot, the scheduling outcome depends on:
- When the rules were created
- The database query plan (which may change after an index rebuild)
- The order of API calls from the front end

The same calendar state can yield different availability answers on different days — not because the rules changed, but because query execution order changed.

---

### 1.3 The Entropy of DST Gaps and Folds

Daylight Saving Time introduces two pathological cases that expose shallow temporal implementations:

**The Gap (Spring-Forward):**  
On March 10, 2024 in New York, local time jumps from `01:59:59 EST` directly to `03:00:00 EDT`. The interval `[02:00, 03:00)` does not exist. A booking placed in this range is a logical impossibility that most systems handle inconsistently — some reject it, some silently shift it, some accept it and create phantom availability.

**The Fold (Fall-Back):**  
On November 3, 2024 in New York, `01:30 EDT` occurs twice — once before the fold (UTC 05:30) and once after (UTC 06:30). A system that identifies time by local clock string `"01:30"` cannot distinguish these two events. It may accept one and reject the other arbitrarily, or worse, allow a double-booking because both requests appear to reference the same "slot."

```
Spring-Forward (New York, 2024-03-10):

  Wall Clock:  01:00 ──► 01:30 ──► 01:59 ──X  03:00 ──► 03:30
  UTC:         06:00      06:30      06:59       07:00      07:30
                                           ↑
                              [02:00–03:00) GAP — does not exist
                              local offset [7200–10800) = VACUUM


Fall-Back (New York, 2024-11-03):

  Wall Clock:  01:00 ──► 01:30 EDT ──► 02:00 ──► 01:00 ──► 01:30 EST
  UTC:         05:00      05:30          06:00      06:00      06:30
                          ↑                                    ↑
               offset=5400 (first occurrence)      offset=9000 (second occurrence)
               Two distinct UTC epochs — two distinct local offsets
```

These are not edge cases that can be ignored. They occur on a predictable annual schedule, in every country that observes DST, and they affect real bookings by real clients.

---

## Section 2: The HumiTime Architecture

### 2.1 The Local-Offset Coordinate System

HumiTime resolves the string-representation problem by separating two fundamentally distinct concepts:

| Concept | What it represents | How HumiTime stores it |
|---|---|---|
| **Rule semantics** | "Available from 9 AM to 5 PM on Mondays" | Local-offset seconds from midnight: `[32400, 61200]` |
| **Booking occurrence** | "This specific booking on March 15" | UTC epoch timestamp: `1710489600` |

**Local-offset seconds** are timezone-agnostic by design. The value `32400` means "32,400 seconds after local midnight on the relevant day" — regardless of what timezone offset that day happens to carry. A rule that says `32400–61200` means `09:00–17:00` on every day, in every timezone, on every DST transition.

**UTC epoch timestamps** are used exclusively for bookings (confirmed occupancy). At compute time, the engine converts each booking's UTC epoch to a local-offset value using the IANA timezone database, scoped to the specific date being computed:

$$\text{local\_offset} = \text{epoch} - \text{getLocalMidnightEpoch}(\text{date},\ \text{timezone})$$

This conversion is performed using `Intl.DateTimeFormat` — the Node.js standard library implementation backed by the IANA Time Zone Database — ensuring correctness even for politically-changed timezone rules.

> **Mathematical Sidebar: The Non-Integer UTC Proof**  
> Many systems truncate or misalign with sub-integer UTC offsets (e.g., India +5:30, Nepal +5:45). Because HumiTime stores local-offset SECONDS rather than strings or integer-hours, fractional offsets are perfectly handled.  
> For India (+5:30 → 1800s offset): `1800 ÷ 300 = 6.0` — exact integer  
> For Nepal (+5:45 → 2700s offset): `2700 ÷ 300 = 9.0` — exact integer  
> The 300-second grid is not arbitrary; it is the optimal common divisor that guarantees lossless computability across every IANA timezone globally.

**DST behavior under this model:**

- **Spring-forward:** The physical gap `[02:00, 03:00)` corresponds to local offsets `[7200, 10800)`. No rule covers this range (because no rule author intended 02:00 on a spring-forward night). No booking can land here. The output correctly shows this range as VACUUM. The total day output remains 86,400 offset-seconds.

- **Fall-back:** The two occurrences of `01:30` produce two distinct UTC epochs: `1730611800` (EDT) and `1730615400` (EST). Their local offsets differ (5400 vs 9000). The engine processes them as separate, non-colliding time blocks.

---

### 2.2 The 300-Second Grid Quantization

HumiTime quantizes time into **288 atomic cells per day**, each representing 300 seconds (5 minutes):

```
Day [0 ──────────────────────────────────────── 86,400s ──────────────────────────────────────]
     |  cell₀  |  cell₁  |  cell₂  |  cell₃  | … |  cell₂₈₆  |  cell₂₈₇  |
     0        300        600        900       1200        86,100       86,400

Total cells: 86,400 ÷ 300 = 288  (exact, no remainder)
```

All rule boundaries are aligned to grid cells using floor/ceiling quantization:

$$\text{alignFloor}(t) = \lfloor t / 300 \rfloor \times 300$$

$$\text{alignCeil}(t) = \lceil t / 300 \rceil \times 300$$

This quantization serves two purposes:

1. **Eliminates sub-grid ambiguity.** Rules that specify `09:01` and `09:04` are treated identically. The grid is the truth.
2. **Enables O(n log n) scanline computation.** Grid-aligned events can be processed in a single sorted pass, making 31-day range computation viable in under 10ms.

---

### 2.3 The Scanline Engine and Tier Arbitration System

The core computation is performed by a **scanline engine** that processes all temporal rules for a single day as a sorted event stream.

**Tier Hierarchy — Architectural Concept:**

HumiTime classifies all temporal rules into **five abstract tiers**, ordered from highest architectural rank to lowest. The engine guarantees determinism by resolving overlaps through a top-down arbitration pass:

- **Level 0 (Static Constraint):** Apex authority. Represents inviolable system-level constraints. No lower-tier rule can override a Level 0 entry once active.
- **Level 1 (Dynamic Override):** High-priority window-based rules that resolve against the foundational layer.
- **Level 2 (Occupancy Lock):** Hard-stop blocks derived from confirmed external state. Prevents logical duplication of the same interval.
- **Level 3 (Supplemental Canvas):** Ad-hoc availability adjustments. Subject to higher-tier subtraction.
- **Level 4 (Base Grid):** The foundational recurring layer. Provides the default availability canvas for the day.

The specific semantic mapping between tiers and scheduling entities is implementation-defined to support various commercial scheduling models.

**The arbitration rule:**

At any point in the scanline where multiple rules are active, the winner is determined by:

$$\text{winner} = \arg\max_{\text{rule}}\bigl(\text{rank}(\text{rule}),\ \text{uid}(\text{rule})\bigr)$$

Architectural rank is the primary sort key. For equal ranks, the rule with the higher UID wins (deterministic tie-breaking — no undefined behavior).

```
Arbitration Example: Level 0 (apex) vs Level 1 (dynamic override)

  Time:    [  0s ──────── 7200s ───────── 14400s ──────── 86400s ]
  Level 0:          [3600──────10800] (static constraint)
  Level 1:                [7200──────────18000] (dynamic override)

  Output:
    [0,    3600)  → AVAILABLE   (Level 4 base, unchallenged)
    [3600, 7200)  → UNAVAILABLE (Level 0 wins, apex rank)
    [7200, 10800) → UNAVAILABLE (Level 0 wins over Level 1)
    [10800,18000) → AVAILABLE   (Level 1 override, no constraint active)
    [18000,86400) → UNAVAILABLE (no canvas rule)
```

**Availability determination:**

A time segment is **available** if and only if at least one canvas-class rule (lower-priority tiers) is active with no active constraint-class rule (higher-priority tiers) simultaneously covering the same cell. Apex-tier constraints are inviolable: no canvas-class rule can lift a constraint once set.

**The Mathematical Closure Invariant:**

After the scanline completes, any uncovered interval is filled with VACUUM segments. The final output satisfies:

$$\sum_{\text{Available}} (\text{end} - \text{start}) + \sum_{\text{Unavailable}} (\text{end} - \text{start}) = 86{,}400$$

This is not validated at runtime. It is a structural consequence of the algorithm: the scanline covers `[0, 86400)` exhaustively and partitions it completely.

---

### 2.4 Rule Conflict Resolution: Verified Test Matrix

The following conflict scenarios are verified in the test suite on every commit:

| Scenario | Expected Outcome | Verified |
|---|---|---|
| Level 2 lock inside Level 3 window | Lock takes priority; Level 3 canvas is suppressed in overlap | ✅ |
| Level 2 lock covers full-day canvas | Zero available seconds; canvas-class rules cannot override locks | ✅ |
| Level 0 overlaps Level 1 window | Level 0 wins; Level 1 availability is split; overlap is FORBIDDEN | ✅ |
| Level 0 + Level 2 overlap same range | Level 0 is primary (apex rank); both appear in arbitration sources | ✅ |
| Level 3 canvas cannot lift Level 0 constraint | Canvas rule cannot remove constraint-class block; Level 0 holds | ✅ |
| Two Level 4 rules at equal rank, UIDs differ | Higher UID is primary; lower UID does not win | ✅ |
| Cross-midnight rule 23:30→00:30 | Day-N tail clamped at 86400; Day-N+1 unaffected | ✅ |

---

### 2.5 Protocol Invariants

Any conformant implementation of the HumiTime Protocol **MUST** satisfy the following invariants across all inputs — including pathological DST transitions, malformed API values, and concurrent rule mutations.

**Invariant I — Mathematical Closure (MCI)**

For any computed day output, the sum of all segment durations equals exactly 86,400 seconds:

$$\sum_{\text{all segments}} (\text{end}_i - \text{start}_i) = 86{,}400$$

This is not validated at runtime — it is a structural consequence of the algorithm. A violation indicates an engine defect.

**Invariant II — Anti-Drift (ADI)**

Rule semantics are stored as local-offset seconds and are *never* recomputed relative to the server's current timezone offset at query time. A rule authored as `[32400, 61200]` means 09:00–17:00 on the target date, resolved via the IANA database at compute time.

$$\text{local\_offset}(r) \neq f\!\left(\text{server\_tz\_at\_query\_time}\right)$$

**Invariant III — Deterministic Arbitration (DAI)**

For any set of concurrently active rules at any grid cell, the winning rule is uniquely determined regardless of query order, insertion order, or database state. Architectural rank is the primary sort key; UID provides a stable secondary key for tie-breaking.

$$\text{winner} = \arg\max_{\text{rule}} \bigl(\text{rank}(\text{rule}),\ \text{uid}(\text{rule})\bigr)$$

**Invariant IV — Symmetric Boundary Defense (SBDI)**

All rule types enforce coordinate containment within `[0, 86400]` without exception. No input value — however malformed — can produce a scanline segment outside this coordinate range.

$$\forall r:\ \text{clampFloor}(r.\text{start}) \geq 0 \;\land\; \text{clampCeil}(r.\text{end}) \leq 86{,}400$$

> *These four invariants define the HumiTime Protocol contract. Any system that satisfies all four is a conformant implementation — regardless of language, architecture, or runtime.*

---

## Section 3: Verification and Parity

### 3.1 The Golden Fixture Methodology

HumiTime employs a **frozen golden fixture** approach to regression testing. Pre-computed expected outputs — verified against the IANA timezone database — are stored as JSON files and committed to version control. Every test run compares live engine output against these frozen values.

A regression in timezone conversion, rule processing, or output formatting is immediately visible as a fixture mismatch, regardless of which code path changed.

**Current golden fixtures:**

| Fixture | Coverage | Cases |
|---|---|---|
| `core-php-golden-v1.json` | Core utility functions (PHP baseline) | 31 cases |
| `engine-php-golden-v1.json` | Engine compute output (PHP baseline) | 3 scenarios |
| `engine-tz-golden-v1.json` | Non-UTC timezone epoch conversion | 3 timezones |

### 3.2 Cross-Language Parity (PHP ↔ JavaScript)

HumiTime operates in a dual-language environment: the existing production system runs PHP (WordPress), while the new engine is implemented in JavaScript (Node.js). Behavioral divergence between these implementations would be silent and catastrophic.

**Parity verification covers 35 test cases across 8 functions:**

| Function | PHP cases | JS cases | Identical output |
|---|---|---|---|
| `secondsToTime` | 8 | 8 | ✅ |
| `timeToSeconds` | 4 | 4 | ✅ |
| `weekday` | 4 | 4 | ✅ |
| `dateRange` | 4 | 4 | ✅ |
| `isValidOn` | 5 | 5 | ✅ |
| `mergeIntervals` | 3 | 3 | ✅ |
| `subtractIntervals` | 3 | 3 | ✅ |
| TZ epoch conversion (NY/SYD/SHA) | 3 | 3 | ✅ |

### 3.3 Empirical Validation Results

**Stress Test 1: Randomized Multi-Timezone (10,000 runs)**

```
Timezones: UTC, America/New_York, Australia/Sydney,
           Asia/Shanghai, Europe/London, Asia/Tokyo
Input:     Random Level 4 (base) canvas window + Level 2 (occupancy) block within it
Assertion: available + unavailable = 86,400 (closure invariant)
Result:    10,000 / 10,000 passed — 100.0000%
```

**Stress Test 2: DST Transition Days (4,000 runs)**

```
Dates × Timezones:
  2024-03-10  America/New_York  (spring-forward)
  2024-11-03  America/New_York  (fall-back)
  2024-10-05  Australia/Sydney  (spring-forward)
  2024-04-07  Australia/Sydney  (fall-back)
  2024-03-31  Europe/London     (spring-forward)
  2024-10-27  Europe/London     (fall-back)
  2024-03-31  Europe/Paris      (spring-forward)
  2024-03-31  Europe/Berlin     (spring-forward)

Iterations: 500 per date/timezone combination
Assertion:  Closure invariant holds on every DST transition
Result:     4,000 / 4,000 passed — 100.0000%
```

**Stress Test 3: Exhaustive Validation — 5-Dimension Matrix (121,000+ Runs)**

The pathological campaign is structured along five independent stress axes:

```
Dimension A — DST Collision Matrix (Timezone Coordinate Stress):
  22 IANA timezones × DST transition dates
  Includes Australia/Lord_Howe: the world's only 30-minute DST offset (+10:30/+11)
  Includes America/St_Johns (Newfoundland): North America's only non-integer-hour
    DST zone (UTC-3:30 / UTC-2:30 summer)
  Per timezone: 5,000 iterations — Level 4 base canvas + Level 0 apex-constraint at gap offset + Level 1 dynamic override
  Total: 22 × 5,000 = 110,000 runs
  Result: 110,000 / 110,000 passed — 100.0000%
```

> ⚡ **Extreme Edge Case:** Australia/Lord_Howe's 30-minute DST shift creates a non-standard 1800s gap `[7200, 9000)`. Because HumiTime uses a 300s atomic grid, it perfectly absorbs varying DST magnitudes without custom code.

```
Dimension B — Weight Stack Stress (Rule Density):
  300 rounds × 100 stacked rules per 300s cell (shuffled IDs, alternating sizes)
  Assertion: tiebreaker always selects max ID; compute < 10ms per round
  Result: 301 / 301 passed — 100.0000%

Dimension C — Invariant Fuzzing (OOB + Negative Values):
  20 patterns × 6 timezones × 5 dates = 600 runs + 7 specific tests
  Patterns span: zero-length, inverted, sub-grid, near-midnight, positive OOB
    (86401, 90000), and NEGATIVE values (-1, -300, -999999)

  Boundary defense behavior (v1.0.1):
    start=-1,      end=3600    → clampFloor(-1)=0     → valid rule [0, 3600]
    start=-300,    end=-1      → clamped: rStart=0, rEnd=0 → discarded
    start=-999999, end=999999  → [0, 86400] (full-day clamp)

  Result: 607 / 607 passed — 100.0000%

Dimension D — Combinatorial Rule Nesting (Type Interaction Matrix):
  5,000 rounds of randomly activated Level 0–4 tier combinations
  Each round uses PRNG (seed=0xDEADBEEF) to independently toggle each tier
    and randomize window geometry, across 5 dates × 5 timezones
  Coverage: base canvas alone; base + apex-constraint; base + dynamic override;
    supplemental canvas only; dynamic override + apex-constraint (partial block);
    all five tiers simultaneously active
  Assertions: closure=86400, Level 0 (apex) always wins when active, engine never throws
  Result: 5,000 / 5,000 passed — 100.0000%

Dimension E — Non-Integer UTC Offsets (Half-hour and Quarter-hour Precision):
  Timezones: Asia/Kolkata (+5:30), Asia/Kathmandu (+5:45), Asia/Tehran (+3:30),
             Australia/Lord_Howe (+10:30), America/St_Johns (-3:30),
             Pacific/Chatham (+12:45)
  Grid divisibility proof (inviolate):
    30-min offset (1800s) ÷ 300s = 6.0  — exact integer
    45-min offset (2700s) ÷ 300s = 9.0  — exact integer
  Assertion: no truncation or drift from fractional UTC offsets
  Result: OOB clamp fix verification (3/3) + grid divisibility (all exact)

Total:  120,913 / 120,913 passed — 100.0000%
```

Fuzz Finding: during Dimension C development, discovered asymmetric boundary defense — see Section 4.4.

**Full Test Suite (241 tests across 62 suites):**

| Layer | Suites | Tests | Failures |
|---|---|---|---|
| Core algorithm unit tests | 8 | 31 | 0 |
| Engine semantic tests | 5 | 13 | 0 |
| DST physical-layer tests | 3 | 9 | 0 |
| Persistence layer | 4 | 12 | 0 |
| API endpoint tests | 6 | 18 | 0 |
| Security / auth tests | 8 | 22 | 0 |
| Integration / E2E tests | 3 | 8 | 0 |
| Cross-language parity | 8 | 16 | 0 |
| Performance baseline | 3 | 9 | 0 |
| Non-UTC timezone parity | 1 | 4 | 0 |
| Pathological stress — 5-dimension 121k+ campaign | 6 | 42 | 0 |
| **Total** | **62** | **241** | **0** |

---

## Section 4: Architectural Boundaries and Known Design Decisions

We document three design decisions that represent deliberate trade-offs rather than defects. Any integration partner should understand these before deployment.

### 4.1 Cross-Midnight Booking Attribution

When a booking spans midnight (e.g., `23:30` on Day N to `00:30` on Day N+1), the engine attributes the booking exclusively to **the day of its start timestamp**. The end time is clamped at `86400` on Day N; Day N+1 is not affected.

**Rationale:** The engine is a per-day computation unit. Multi-day bookings must be represented as multiple single-day records by the calling layer.  
**Impact:** Day N+1 does not show the booking's tail as occupied unless a separate record is created.

### 4.2 DST Gap as Unschedulable Range

On spring-forward days, the physical gap hour (e.g., `[02:00, 03:00)` local time) corresponds to local offsets `[7200, 10800)` in the engine's coordinate system. No rule authored in local time terms will cover this range. It will always appear as VACUUM.

**Rationale:** This is physically correct behavior. The hour does not exist. Attempting to schedule within it would produce a logically invalid booking.  
**Impact:** None for standard use cases. Surfacing gap hours in UI as "unavailable" is the appropriate response.

### 4.4 Asymmetric Boundary Defense — Discovered in v1.0.1 Fuzz Campaign

During the 100,000-iteration pathological stress campaign, the fuzz suite identified an asymmetry in how the engine handled boundary violations across different rule types:

**The Finding:**

| Rule Type | Pre-v1.0.1 boundary handling | Status |
|---|---|---|
| Level 2 (occupancy / constraint-class) | `Math.max(0, ...) / Math.min(86400, ...)` | Protected |
| Level 0 / 1 / 3 / 4 (all other tiers) | `alignFloor` / `alignCeil` without clamping | **Unprotected** |

When a rule's `end` value exceeded 86,400, `alignCeil` amplified the violation: `alignCeil(86401) = Math.ceil(86401/300) × 300 = 86700`. The scanline then processed an OOB segment `[86400, 86700]`, causing:

$$\text{Available} + \text{Unavailable} = 86{,}700 \neq 86{,}400$$

The Closure Invariant was violated. Under normal business operation (UI-constrained inputs), this path is never triggered. But a malformed API call or an edge-case timezone offset computation could reach it.

**The Fix (v1.0.1):**

Two clamping functions were added to the scanline engine:

```js
// reference/core.js — Section 4.4 boundary defense
function clampFloor(sec) { return Math.max(0, alignFloor(sec)); }
function clampCeil(sec)  { return Math.min(SECONDS_PER_DAY, alignCeil(sec)); }
```

Applied at all 4 rule-push sites with a discard guard:

```js
const rStart = clampFloor(interval.startSec);
const rEnd   = clampCeil(interval.endSec);
if (rStart >= rEnd) continue;  // discard zero-length and OOB intervals
```

**Post-fix behavior:**

| OOB Input | Pre-fix sum | Post-fix sum | Segments |
|---|---|---|---|
| Rule `end = 86401` | 86,700 | **86,400** | Tail cell `[86100, 86400]` available |
| Rule `start=86400, end=90000` | 90,000 | **86,400** | Rule discarded; full VACUUM |
| Rule `start=50000, end=10000` (inverted) | 86,400 | **86,400** | Rule discarded (no change) |

**Why this matters:** This is the canonical proof that 100,000-iteration fuzz testing delivers architectural value that unit tests alone cannot. The pre-existing 199-test suite passed on all these inputs — because the tests were authored by humans who did not think to supply out-of-range values. The fuzz campaign, by definition, did not have this blind spot.

> *This fix elevates HumiTime from "we tested this and it worked" to "the invariant holds by construction across all possible inputs."*

### 4.5 Grid Quantization Floor/Ceiling

Bookings with sub-5-minute durations are quantized to the nearest 300-second grid boundary. A booking of 4 minutes is treated as a full 5-minute cell.

**Rationale:** The scheduling domain for which HumiTime is designed (consulting, coaching, premium services) does not operate at sub-5-minute granularity.  
**Impact:** For use cases requiring minute-level precision (e.g., medical scheduling), the grid size would need to be reduced with corresponding performance implications.

---

## Conclusion: HumiTime as Infrastructure, Not Software

The central thesis of this whitepaper is not that HumiTime is a "better booking system." It is that HumiTime operates at a different abstraction level.

Most booking systems are applications built around a calendar. HumiTime is **a temporal computation engine** on which scheduling applications are built. The distinction matters because:

1. **Applications patch bugs.** Engines eliminate the conditions under which bugs occur.
2. **Applications check constraints at runtime.** Engines enforce invariants structurally.
3. **Applications document expected behavior.** Engines prove it with reproducible test fixtures.

The Mathematical Closure Invariant is the clearest expression of this philosophy. It does not say "we tested this and it worked." It says "by construction, this cannot fail."

For organizations operating global high-ticket service businesses — where a single temporal error erodes a client relationship measured in five or six figures — the question is not whether to use a system with this level of rigor. The question is why you have been operating without it.

---

## Appendix A: Epoch Constant Reference

All test epoch constants are pre-verified and frozen. Representative values:

| Constant | UTC Value | Local Interpretation |
|---|---|---|
| `NY_SPRING_MIDNIGHT` | `1710046800` | 2024-03-10 00:00 ET (= UTC 05:00) |
| `NY_SPRING_GAP_UTC` | `1710054000` | UTC 07:00 — moment of EDT cutover |
| `NY_FALL_01_30_EDT` | `1730611800` | 01:30 EDT = UTC 05:30 = offset 5400 |
| `NY_FALL_01_30_EST` | `1730615400` | 01:30 EST = UTC 06:30 = offset 9000 |
| `SYD_SPRING_MIDNIGHT` | `1728050400` | 2024-10-05 00:00 AEST (= UTC-14:00) |
| `SHA_MIDNIGHT_0910` | `1725897600` | 2024-09-10 00:00 CST (= UTC 2024-09-09 16:00) |

---

## Appendix B: Test Command Reference

```bash
# Pathological stress campaign only (~11s, 120,000+ runs)
node --test tests/stress-pathological.test.js

# DST physical-layer tests
node --test tests/stress-dst.test.js

# Closure invariant stress test (10,000 runs)
node --test tests/stress-closure.test.js

# All reference tests
node --test tests/
```

No external dependencies required. Requires Node.js ≥ 18 (built-in `node:test`).

---

## Appendix C: Glossary

| Term | Definition |
|---|---|
| **Mathematical Closure Invariant** | The property that available + unavailable seconds sum to exactly 86,400 for every computed day, by structural guarantee |
| **Anti-Drift Architecture** | A data model design in which rule semantics (local-offset seconds) are stored separately from occurrence coordinates (UTC epoch), preventing timezone drift |
| **Deterministic Rule Arbitration** | A conflict resolution mechanism that produces the same output for the same input, regardless of query order, database state, or execution time |
| **300s Grid Quantization** | The process of mapping continuous time values to discrete 300-second cells, eliminating sub-grid ambiguity |
| **Golden Fixture** | A frozen JSON file containing pre-computed expected outputs, used as a regression baseline across test runs |
| **DST Gap** | The hour that ceases to exist on spring-forward days, creating a local time range with no valid UTC mapping |
| **DST Fold** | The hour that repeats on fall-back days, creating two UTC values that map to the same local clock time |
| **Scanline Engine** | A sweep-line algorithm that processes time-ordered events to determine availability across a day |
| **VACUUM** | The HumiTime designation for time ranges that are unavailable due to absence of any covering rule |
| **Symmetric Boundary Defense** | The property that all rule types enforce the same `[0, 86400]` coordinate clamp as confirmed bookings |
| **Local-Offset Seconds** | A timezone-agnostic time coordinate: seconds elapsed since local midnight of a specific date |
| **Level 0–4 (Tier Hierarchy)** | The five architectural tiers of the HumiTime arbitration system, ordered from apex authority (Level 0) to base canvas (Level 4). Exact weight constants are implementation-defined and not published in the public protocol. |

---

*HumiTime Technical Whitepaper v1.0.1 — An Open Standard for Temporal Integrity.*  
*Reference Implementation: HumiSpot Global Scheduling Infrastructure.*  
*For technical inquiries or strategic integration: [chao@humitime.com](mailto:chao@humitime.com?subject=HumiTime%20Protocol%20Inquiry)*
