# HumiTime Protocol — Formal Invariant Declarations

**Version:** 1.0.1  
**Status:** Normative  
**License:** CC BY-NC 4.0

This document formally declares the invariants that any correct implementation of the HumiTime Protocol must satisfy. These invariants are the engineering contract — not recommendations, not best practices, but structural requirements.

---

## Invariant I: The Mathematical Closure Invariant (MCI)

**Statement:**

For any valid day computation output $D$ covering the interval $[0, 86400)$:

$$\sum_{s \in D_{\text{available}}} (\text{end}(s) - \text{start}(s)) \;+\; \sum_{s \in D_{\text{unavailable}}} (\text{end}(s) - \text{start}(s)) \;=\; 86{,}400$$

**Implications:**

- The output set is a **complete partition** of $[0, 86400)$. No second is uncounted.
- No segment overlaps with any other segment.
- The invariant holds regardless of timezone, DST state, or rule configuration.
- It holds on DST gap days (23-hour days in wall-clock terms) because HumiTime operates in local-offset coordinates, not wall-clock hours.
- It holds on DST fold days (25-hour days in wall-clock terms) for the same reason.

**Verification:**

```js
import { checkClosure } from '../reference/core.js';

const isValid = checkClosure(segments);
// true if and only if all (end - start) values sum to exactly 86400
```

**Failure mode:** Any implementation that stores rule boundaries as wall-clock strings will violate MCI on DST transition days, because the conversion from string to offset is state-dependent at query time.

---

## Invariant II: The Anti-Drift Invariant (ADI)

**Statement:**

For any rule $R$ with semantic intent "available from time $T_1$ to time $T_2$ local time on day type $W$":

$$\text{offset}(R) = [T_1 \times 3600,\; T_2 \times 3600] \quad \text{in seconds from local midnight}$$

This offset is **stored once** and **never recomputed** relative to a timezone offset at query time.

**Implications:**

- A rule meaning "09:00–17:00" is stored as `[32400, 61200]`.
- On a DST transition day, this rule still means "09:00–17:00 local time."
- Server migrations, timezone database updates, and DST changes do not alter stored rule semantics.
- The only time UTC epoch appears in the system is for confirmed bookings (occupancy), never for rule boundaries.

**Corollary:** The only legitimate use of `Intl.DateTimeFormat` or equivalent at compute time is to convert a booking's UTC epoch to a local-offset value for comparison against rule offsets. Not to interpret rule boundaries.

---

## Invariant III: The Deterministic Arbitration Invariant (DAI)

**Statement:**

For any two rules $R_a$ and $R_b$ covering an overlapping time interval $I$:

$$\text{winner}(R_a, R_b) = \begin{cases} R_a & \text{if } w(R_a) > w(R_b) \\ R_b & \text{if } w(R_b) > w(R_a) \\ \max(\text{id}(R_a), \text{id}(R_b)) & \text{if } w(R_a) = w(R_b) \end{cases}$$

where $w(R)$ is the numeric weight of rule $R$.

**The outcome is identical regardless of:**
- Database query order
- Rule insertion timestamp
- ORM load sequence
- API call ordering

**Weight constants (normative):**

| Tier | Weight |
|------|--------|
| R0⁻ (Global Block) | 1100 |
| R1 (Event Sovereign) | 999 |
| R3 (Confirmed Booking) | 850 |
| R0⁺ (Supplemental Open) | 500 |
| R2 (Base Schedule) | 100 |

These values are fixed. Implementations must not alter them.

---

## Invariant IV: The Symmetric Boundary Defense Invariant (SBDI) — *v1.0.1*

**Statement:**

For any rule $R$ with interval $[\text{start}, \text{end})$ supplied to the engine:

$$\text{clampFloor}(\text{start}) = \max\!\bigl(0,\; \lfloor\text{start} / 300\rfloor \times 300\bigr)$$
$$\text{clampCeil}(\text{end}) = \min\!\bigl(86400,\; \lceil\text{end} / 300\rceil \times 300\bigr)$$

If $\text{clampFloor}(\text{start}) \geq \text{clampCeil}(\text{end})$, the rule is **discarded silently** — it does not affect the output.

**This applies to all rule types equally.** Prior to v1.0.1, R3 (confirmed bookings) was protected but R0⁻, R1, R2, and R0⁺ were not. The asymmetry was a latent invariant violation.

**Implications:**

- Inputs of $(-\infty, +\infty)$ are valid: they are clamped to $[0, 86400]$.
- Negative start values do not crash the engine; they produce `clampFloor = 0`.
- Values exceeding 86,400 do not violate MCI; they are clamped to 86,400 before processing.
- Inverted intervals (start > end) are discarded, not rejected with an error.

**Discovery:** Found during the v1.0.1 fuzz campaign (Dimension C — Invariant Fuzzing, 607 pathological inputs). See whitepaper Section 4.4.

---

## Invariant V: The Grid Divisibility Invariant (GDI)

**Statement:**

For any IANA timezone with a UTC offset of $k$ half-hours:

$$k \times 1800 \mod 300 = 0$$

And for any IANA timezone with a UTC offset of $m$ quarter-hours:

$$m \times 900 \mod 300 = 0$$

**Proof:**

- $1800 = 6 \times 300$ — exact multiple
- $900 = 3 \times 300$ — exact multiple

Therefore, every UTC offset in the IANA timezone database is representable as an exact integer number of grid cells. The 300-second grid introduces zero quantization error for any real-world timezone.

**Note:** The world's most extreme fractional offset is Pacific/Chatham (UTC+12:45 / +13:45 DST). Its 45-minute offset = 2700s = exactly 9 cells. Lord Howe Island's 30-minute DST shift = 1800s = exactly 6 cells. Both are exact.

---

*These invariants are normative for all versions ≥ 1.0.1 of the HumiTime Protocol.*  
*Proposals to amend any invariant require a new major version designation.*
