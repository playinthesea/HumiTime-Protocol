# HumiTime Protocol — Weight Hierarchy Specification

**Version:** 1.0.1  
**Status:** Normative  
**License:** CC BY-NC 4.0

This document is the authoritative specification of the HumiTime rule weight hierarchy. Any implementation that deviates from these weight values or arbitration semantics is not compliant with the HumiTime Protocol.

---

## 1. Overview

The HumiTime engine processes multiple rules that may cover overlapping time intervals. Rather than resolving conflicts through implicit mechanisms (insertion order, query plan, ORM load sequence), the Protocol assigns each rule type a fixed numeric weight. Conflict resolution is then a deterministic function of weight and rule ID.

This design produces the **Deterministic Arbitration Invariant**: the same set of rules always produces the same availability output, independent of when or how those rules are queried.

---

## 2. The Five Tiers

### R0⁻ — Global Block (Weight: 1100)

**Semantics:** Inviolable subtraction. Marks time as unconditionally unavailable.

**Use cases:** Public holidays, system maintenance windows, blackout periods, legal restrictions.

**Arbitration properties:**
- Wins against all other rule types without exception.
- Cannot be overridden by any canvas rule (R0⁺, R1, R2).
- If R0⁻ and R3 cover the same interval, R0⁻ is primary (1100 > 850), but R3 is still recorded as a source in the output metadata.
- Multiple R0⁻ rules at the same interval are arbitrated by ID (higher ID wins).

```
R0⁻ example: Holiday block 2024-12-25

  [0s ─────────────────────────────── 86400s]
  R0⁻: [0, 86400]  weight=1100

  Output: 0 available seconds — entire day is UNAVAILABLE
  Even if R1 (event) or R2 (base schedule) is active: R0⁻ wins everywhere.
```

---

### R1 — Event Sovereign (Weight: 999)

**Semantics:** Canvas rule scoped to a specific event. Overrides the base schedule for the duration of a particular occurrence.

**Use cases:** "I am available for this specific workshop from 14:00–18:00 on March 15, even though my base schedule is closed that day."

**Arbitration properties:**
- Wins against R0⁺ (500) and R2 (100).
- Loses to R0⁻ (1100) — an R1 event window inside a holiday block is still unavailable.
- Loses to R3 (850) for confirmed occupancy — a booking inside an R1 window blocks availability.

---

### R3 — Confirmed Booking (Weight: 850)

**Semantics:** Real occupancy. A client slot has been confirmed. Blocks double-booking within the covered interval.

**Use cases:** Confirmed client sessions, held slots, reserved time.

**Arbitration properties:**
- Wins against canvas rules (R0⁺, R1, R2) — a booking inside an available window makes that window unavailable.
- Loses to R0⁻ (1100) — R0⁻ is still primary, but R3 is recorded in output sources.
- R3 does not create availability; it removes it.

**Boundary protection:** R3 intervals have always been clamped to `[0, 86400]` in the reference implementation. As of v1.0.1, all other rule types receive the same protection (see SBDI in `INVARIANTS.md`).

---

### R0⁺ — Supplemental Open (Weight: 500)

**Semantics:** Ad-hoc availability extension. Adds available time that was not present in the base schedule.

**Use cases:** "I'm making myself available this Saturday even though Saturdays are normally closed."

**Arbitration properties:**
- Wins against R2 (100).
- Loses to R0⁻ (1100), R1 (999), and R3 (850).
- R0⁺ cannot protect time from R0⁻: a supplemental open window inside a Global Block is still unavailable.
- R0⁺ cannot protect time from R3: a booking inside a supplemental window blocks it.

---

### R2 — Base Schedule (Weight: 100)

**Semantics:** Weekly recurring availability. The foundational layer that defines standard operating hours.

**Use cases:** "Available Monday–Friday, 09:00–17:00" — recurring rules that apply to every matching weekday.

**Arbitration properties:**
- Lowest weight. Loses to all other rule types.
- Multiple R2 rules at the same interval: higher ID wins.
- R2 provides the availability that all higher-weight rules modify, extend, or block.

---

## 3. Arbitration Algorithm

For any time interval $I$ covered by a set of active rules $\{R_1, R_2, \ldots, R_n\}$:

**Step 1 — Primary selection:**
$$\text{primary} = \arg\max_{R \in \{R_1 \ldots R_n\}}\bigl(w(R),\; \text{id}(R)\bigr)$$

**Step 2 — Availability determination:**

A segment is **available** if and only if both conditions hold:
1. The primary rule is a **canvas rule** (R0⁺, R1, or R2)
2. No **subtraction rule** (R0⁻ or R3) is active in the same interval

If a subtraction rule is active, the interval is **unavailable**, regardless of the canvas rule's weight.

**Step 3 — Source recording:**

All rules active in the interval are recorded as `sources` in the output metadata. The `primary` field identifies the winning rule. This enables full auditability: given any output segment, you can reconstruct exactly which rules produced it.

---

## 4. Rule Interaction Matrix

| Active rules | Canvas winner | Subtraction present | Result |
|---|---|---|---|
| R2 only | R2 (100) | No | **AVAILABLE** |
| R2 + R3 | R2 (100) | R3 (850) | **UNAVAILABLE** (R3 is subtraction, higher weight, primary) |
| R1 + R2 | R1 (999) | No | **AVAILABLE** (R1 is primary canvas) |
| R0⁻ + R1 | — | R0⁻ (1100) | **UNAVAILABLE** (R0⁻ wins, canvas irrelevant) |
| R0⁻ + R3 | — | R0⁻ (1100) | **UNAVAILABLE** (R0⁻ primary, R3 in sources) |
| R0⁺ + R0⁻ | — | R0⁻ (1100) | **UNAVAILABLE** (R0⁺ cannot lift R0⁻) |
| R2 only, no canvas elsewhere | — | No | **UNAVAILABLE** (VACUUM — no canvas) |
| R1 + R0⁺ | R1 (999) | No | **AVAILABLE** (R1 primary) |

---

## 5. Tie-Breaking

When two rules of identical type and weight cover the same interval (e.g., two R2 base schedule rules for overlapping windows):

$$\text{winner} = R_{\max(\text{id})}$$

The rule with the higher database ID wins. This is not arbitrary — higher IDs correspond to more recently created rules, which in practice represent more recent operator intent. The tie-breaking rule is deterministic: the same two rules in conflict always resolve the same way.

**There is no tie at weight parity:** rule IDs are unique integers in a monotonically increasing sequence. No two rules have the same ID. Ties in weight are always resolved by ID.

---

## 6. Weight Immutability

The five weight constants are **protocol-level constants**. They are not configurable at the application level, operator level, or per-deployment.

An implementation that allows operators to customize weights is not compliant with the HumiTime Protocol. The guarantee of deterministic arbitration across integrations depends on all implementations sharing identical weight constants.

Proposed changes to weight constants require a new major protocol version.

---

*This specification is normative for HumiTime Protocol v1.0.1.*  
*Cross-reference: `INVARIANTS.md` §III (Deterministic Arbitration Invariant).*
