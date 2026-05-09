# HumiTime Protocol — Tier Arbitration Specification

**Version:** 1.0.1  
**Status:** Normative (public skeleton)  
**License:** CC BY-NC 4.0

> **Note:** This document describes the structural architecture of the HumiTime tier system. The exact numeric weight constants, their distances, and any non-linear interpolation applied during arbitration are implementation-defined values that are **not published** in this reference repository. What is published: the number of tiers (five), the top-down resolution order, and the deterministic tie-break rule by UID.

---

## 1. Overview

The HumiTime engine processes multiple rules that may cover overlapping time intervals. Rather than resolving conflicts through implicit mechanisms (insertion order, query plan, ORM load sequence), the Protocol assigns each rule type a fixed architectural rank. Conflict resolution is then a deterministic function of rank and rule UID.

This design produces the **Deterministic Arbitration Invariant**: the same set of rules always produces the same availability output, independent of when or how those rules are queried.

---

## 2. The Five Tiers

HumiTime defines exactly **five** rule tiers, designated Level 0 through Level 4. Level 0 has the highest architectural rank (apex). Level 4 has the lowest rank (base layer).

> The exact numeric weight constants assigned to each tier, their relative distances, and any non-linear adjustments applied by the production arbitration engine are **not published here**. This section describes structural properties only.

### Level 0 — Static Constraint (Apex)

**Class:** Subtraction (constraint-class)

**Role:** Inviolable block. Marks time as unconditionally unavailable. Cannot be lifted by any canvas-class rule.

**Use cases:** Public holidays, system maintenance windows, blackout periods, legal restrictions.

**Arbitration properties:**
- Wins against all other tiers without exception.
- If a Level 0 rule and a Level 2 occupancy rule cover the same interval, Level 0 is primary; Level 2 is recorded in output sources.
- Multiple Level 0 rules at the same interval are arbitrated by UID (higher UID wins).

```
Level 0 example: Holiday block 2024-12-25

  [0s ─────────────────────────────── 86400s]
  Level 0: [0, 86400]  (apex rank)

  Output: 0 available seconds — entire day is UNAVAILABLE
  Even if Level 1 (event) or Level 4 (base schedule) is active: Level 0 wins.
```

---

### Level 1 — Dynamic Override (Event Sovereign)

**Class:** Canvas (canvas-class)

**Role:** Canvas rule scoped to a specific event occurrence. Overrides the base schedule for the duration of a particular event.

**Use cases:** "Available for this specific workshop 14:00–18:00 on March 15, even though my base schedule is closed that day."

**Arbitration properties:**
- Wins against Level 3 and Level 4 canvas rules.
- Loses to Level 0 (apex) — a Level 1 event window inside a Level 0 block is still unavailable.
- Loses to Level 2 (occupancy) within the overlapping interval.

---

### Level 2 — Confirmed Occupancy

**Class:** Subtraction (constraint-class)

**Role:** Real occupancy. A confirmed slot blocks double-booking within the covered interval.

**Use cases:** Confirmed client sessions, held slots, reserved time.

**Arbitration properties:**
- Wins against all canvas-class tiers (Level 1, Level 3, Level 4) — a booking inside an open window makes that segment unavailable.
- Loses to Level 0 — Level 0 is still primary, but Level 2 is recorded in output sources.
- Level 2 does not create availability; it removes it.

**Boundary protection:** Level 2 intervals have always been clamped to `[0, 86400]` in the reference implementation. As of v1.0.1, all tiers receive the same protection (see SBDI in `INVARIANTS.md`).

---

### Level 3 — Supplemental Canvas

**Class:** Canvas (canvas-class)

**Role:** Ad-hoc availability extension. Adds available time outside the base schedule.

**Use cases:** "Available this Saturday even though Saturdays are normally closed."

**Arbitration properties:**
- Wins against Level 4 (base).
- Loses to Level 0, Level 1, and Level 2.
- Level 3 cannot protect time from Level 0: a supplemental open window inside a Level 0 block is still unavailable.
- Level 3 cannot protect time from Level 2: a confirmed booking inside a supplemental window blocks it.

---

### Level 4 — Base Schedule

**Class:** Canvas (canvas-class)

**Role:** Weekly recurring availability. The foundational layer that defines standard operating hours.

**Use cases:** "Available Monday–Friday, 09:00–17:00" — recurring rules applied to every matching weekday.

**Arbitration properties:**
- Lowest rank. Loses to all other tiers.
- Multiple Level 4 rules at the same interval: higher UID wins.
- Level 4 provides the availability canvas that all higher-rank rules modify, extend, or block.

---

## 3. Arbitration Algorithm

For any time interval $I$ covered by a set of active rules $\{r_1, r_2, \ldots, r_n\}$:

**Step 1 — Primary selection:**
$$\text{primary} = \arg\max_{r \in \{r_1 \ldots r_n\}}\bigl(\text{rank}(r),\; \text{uid}(r)\bigr)$$

where $\text{rank}(r)$ is the tier level of the rule (Level 0 = highest rank, Level 4 = lowest rank), and $\text{uid}(r)$ is the rule's unique integer identifier used for tie-breaking within the same tier.

**Step 2 — Availability determination:**

A segment is **available** if and only if both conditions hold:
1. The primary rule is a **canvas-class rule** (Level 1, Level 3, or Level 4)
2. No **constraint-class rule** (Level 0 or Level 2) is active in the same interval

If a constraint-class rule is active, the interval is **unavailable**, regardless of the canvas rule's rank.

**Step 3 — Source recording:**

All rules active in the interval are recorded as `sources` in the output metadata. The `primary` field identifies the winning rule. This enables full auditability: given any output segment, you can reconstruct exactly which rules produced it.

---

## 4. Rule Interaction Matrix

| Active rules | Canvas winner | Constraint present | Result |
|---|---|---|---|
| Level 4 only | Level 4 (base) | No | **AVAILABLE** |
| Level 4 + Level 2 | Level 4 (base) | Level 2 (occupancy) | **UNAVAILABLE** (Level 2 is constraint-class, higher rank, primary) |
| Level 1 + Level 4 | Level 1 (event) | No | **AVAILABLE** (Level 1 is primary canvas) |
| Level 0 + Level 1 | — | Level 0 (apex) | **UNAVAILABLE** (Level 0 wins, canvas irrelevant) |
| Level 0 + Level 2 | — | Level 0 (apex) | **UNAVAILABLE** (Level 0 primary, Level 2 in sources) |
| Level 3 + Level 0 | — | Level 0 (apex) | **UNAVAILABLE** (Level 3 cannot lift Level 0) |
| Level 4 only, no canvas elsewhere | — | No | **UNAVAILABLE** (VACUUM — no canvas rule active) |
| Level 1 + Level 3 | Level 1 (event) | No | **AVAILABLE** (Level 1 primary) |

---

## 5. Tie-Breaking

When two rules of the same tier level cover the same interval (e.g., two Level 4 base schedule rules for overlapping windows):

$$\text{winner} = r_{\max(\text{uid})}$$

The rule with the higher UID wins. This is not arbitrary — higher UIDs correspond to more recently created rules, which in practice represent more recent operator intent. The tie-breaking rule is deterministic: the same two rules in conflict always resolve the same way.

**There is no true tie:** rule UIDs are unique integers in a monotonically increasing sequence. No two rules have the same UID. Rank ties are always resolved by UID.

---

## 6. Tier Rank Immutability

The five tier levels and their relative ordering are **protocol-level constants**. The structural ranking (Level 0 = apex, Level 4 = base) is not configurable at the application, operator, or per-deployment level.

An implementation that allows operators to reorder tier precedence is not compliant with the HumiTime Protocol. The guarantee of deterministic arbitration across integrations depends on all implementations sharing an identical tier hierarchy.

> **Implementation note:** The exact numeric weights assigned internally to each tier, and any non-linear computation applied during sub-segment arbitration, are implementation-defined. These are not part of the public protocol specification.

Proposed changes to tier structure require a new major protocol version.

---

*This specification is normative for HumiTime Protocol v1.0.1.*  
*Cross-reference: `INVARIANTS.md` §III (Deterministic Arbitration Invariant).*
