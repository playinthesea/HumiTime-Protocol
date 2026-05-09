# HumiTime Protocol

**139,187 Runs · 0 Failures · 100.0000% Temporal Integrity**

> *While most systems treat time as a string to be parsed, HumiTime treats time as a coordinate system to be enclosed. Through 300s grid quantization and a five-tier scanline arbitration hierarchy, we guarantee zero temporal drift — even across the world’s most pathological DST boundaries.*
**→ Interactive Documentation:** [humitime.com](https://humitime.com)

| Page | Description |
|------|-------------|
| [Platform Overview](https://humitime.com/#landing) | What HumiTime solves and why |
| [Engine](https://humitime.com/#engine) | 300s grid + L0–L4 arbitration architecture |
| [Metrics](https://humitime.com/#metrics) | 139,187 stress test results |
| [Whitepaper](https://humitime.com/#whitepaper) | Full technical specification (rendered) |
| [Drift Crisis](https://humitime.com/#drift) | The commercial cost of temporal failure |
| [Architect](https://humitime.com/#author) | Protocol author & contact |
---

## The Problem

Most scheduling systems fail silently. The failure modes are not random — they are structural:

1. **Timezone Drift** — Rules stored as `"09:00"` strings change their UTC meaning on every DST transition, server migration, or multi-region deployment. No data changes. The behavior changes anyway.

2. **Non-Deterministic Conflict Resolution** — When two rules overlap the same time slot, most systems resolve the conflict via `ORDER BY updated_at` or ORM load order. The same calendar state yields different availability answers on different days.

3. **DST Pathology** — Spring-forward creates an hour that does not exist. Fall-back creates an hour that exists twice. Systems that represent time as wall-clock strings cannot distinguish these cases. Double-bookings and phantom availability are the result.

These are not edge cases. They occur on a predictable annual schedule, in every country that observes DST, affecting real clients whose time is measured in thousands of dollars per hour.

---

## The Protocol

HumiTime eliminates all three root causes through four architectural properties:

### 1. Local-Offset Coordinate System

Rules are stored as **seconds from local midnight** — timezone-agnostic by construction. The value `32400` means `09:00` on every day, in every timezone, across every DST transition. Drift is structurally impossible.

$$\text{local\_offset} = \text{epoch} - \text{getLocalMidnightEpoch}(\text{date},\ \text{timezone})$$

### 2. 300-Second Grid Quantization

All time values are quantized to a 288-cell atomic grid (86,400 ÷ 300 = 288 cells/day):

```
Day [0 ──────────────────────────── 86,400s ────────────────────────────]
     |  cell₀  |  cell₁  |  cell₂  | … |  cell₂₈₇  |
     0        300        600        900          86,400
```

The 300-second unit is not arbitrary. It is the **optimal common divisor** of every real-world scheduling increment (30 min, 45 min, 60 min, 90 min) and every IANA timezone offset (including Nepal +5:45 and India +5:30).

$$\text{alignFloor}(t) = \lfloor t / 300 \rfloor \times 300$$
$$\text{alignCeil}(t) = \lceil t / 300 \rceil \times 300$$

### 3. Deterministic Tier-Based Arbitration

Every rule is assigned to one of five tiers. When rules overlap, the highest tier wins — always. No undefined behavior, no query-order dependence.

| Level | Semantic Class       | Arbitration Role                                |
|-------|----------------------|-------------------------------------------------|
| L0    | Systemic Constraint  | Apex — inviolable. Cannot be overridden.        |
| L1    | Dynamic Override     | High-priority occurrence-scoped window.         |
| L2    | Occupancy Lock       | Hard block from confirmed external state.       |
| L3    | Supplemental Canvas  | Ad-hoc availability extension.                 |
| L4    | Atomic Fabric        | Base 300s grid — foundation layer.              |

Exact tier rank constants are implementation-defined and not published here. The arbitration outcome is deterministic by the rank ordering above; for equal-rank rules, the higher rule UID wins.

$$\text{winner} = \arg\max_{\text{rule}}\bigl(\text{rank}(\text{rule}),\ \text{uid}(\text{rule})\bigr)$$

For equal ranks, the higher rule ID wins. Ties are resolved deterministically in all cases.

### 4. Mathematical Closure Invariant

After the scanline completes, all uncovered intervals are filled as `VACUUM`. The output satisfies:

$$\sum_{\text{Available}} (\text{end} - \text{start}) + \sum_{\text{Unavailable}} (\text{end} - \text{start}) = 86{,}400$$

This is not a runtime check. It is a **structural guarantee** of the algorithm. Every second of every day is accounted for — no gaps, no overlaps.

---

## Verification

Clone and run the pathological stress suite directly:

```bash
git clone https://github.com/humitime/HumiTime-Protocol.git
cd HumiTime-Protocol
node --test tests/stress-pathological.test.js
```

No dependencies. No configuration. Node.js ≥ 18 only.

Expected output:
```
▶ [Dimension A] DST Collision Matrix — 22 timezones × 500 iterations
  ✔ closure invariant holds across all DST transitions (110,000 runs)
▶ [Dimension B] Weight Stack Stress — 300 rounds × shuffled rule density
  ✔ deterministic arbitration under maximum rule density
▶ [Dimension C] Invariant Fuzzing — OOB, negative, sub-grid inputs
  ✔ symmetric boundary defense (v1.0.1) holds on all pathological inputs
▶ [Dimension D] Combinatorial Rule Nesting — PRNG seed 0xDEADBEEF
  ✔ closure invariant holds across all rule type combinations
▶ [Dimension E] Non-Integer UTC Offsets — half-hour and quarter-hour
  ✔ 300s grid absorbs all fractional timezone offsets without residue

ℹ tests 5
ℹ pass 5
ℹ fail 0
```

---

## Toolchain

### DriftRadar

For visual verification of 300s atomic grid alignment across global municipalities, refer to **[HumiTime DriftRadar](https://humispot.com/driftradar)**.

DriftRadar provides a live, browser-based audit of how the HumiTime grid aligns with every IANA-registered timezone offset — including non-integer offsets (Nepal +5:45, India +5:30) and half-hour DST (Lord Howe Island). It is the interactive proof of the Dimension E invariant (`2700 ÷ 300 = 9.0 EXACT`).

---

## Repository Structure

```
HumiTime-Protocol/
│
├── README.md                    ← This file
├── whitepaper.md                ← Full technical whitepaper (v1.0.1)
│
├── spec/
│   ├── INVARIANTS.md            ← Formal declaration of protocol invariants
│   └── WEIGHT-PROTOCOL.md      ← Authoritative weight hierarchy specification
│
├── reference/
│   ├── README.md                ← Scope and usage notes
│   ├── core.js                  ← Reference implementation (6 pure functions)
│   └── epochs.js                ← Verified epoch constants (Appendix A)
│
└── tests/
    ├── README.md                ← Test design philosophy and run instructions
    ├── stress-closure.test.js   ← Closure invariant stress (10,000 runs)
    ├── stress-dst.test.js       ← DST physical-layer verification (4,000 runs)
    └── stress-pathological.test.js ← 5-dimension pathological campaign (120k+)
```

---

## Read the Whitepaper

The full technical whitepaper is available at [`whitepaper.md`](./whitepaper.md).

It covers:
- The three root causes of temporal logic collapse
- The local-offset coordinate system and its DST invariance proof
- The scanline engine and weight arbitration algorithm
- The v1.0.1 boundary defense discovery via fuzz testing
- The complete 241-test, 62-suite verification methodology

---

## License

| Asset | License |
|-------|---------|
| `whitepaper.md`, `spec/` | [CC BY-NC 4.0](./LICENSE-DOCS) — Attribution required, no commercial use without permission |
| `reference/`, `tests/` | [MIT](./LICENSE-CODE) — Free to use, study, and integrate |

---

## Contact

Protocol inquiries, integration questions, architectural consultation:

**Cheng Chao** — Chief Architect, HumiTime Protocol  
[chao@humitime.com](mailto:chao@humitime.com?subject=HumiTime%20Protocol%20Inquiry)  
[linkedin.com/in/cheng-chao](https://www.linkedin.com/in/cheng-chao/)

---

*HumiTime Protocol v1.0.1 — An Open Standard for Temporal Integrity.*  
*Reference Implementation: HumiSpot Global Scheduling Infrastructure.*
