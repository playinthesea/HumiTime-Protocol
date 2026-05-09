# Tests

Verification tests for the HumiTime Protocol reference implementation.

## Philosophy

These tests are designed to validate **mathematical properties**, not business logic.

The tests do not test the production HumiTime engine. They verify that:
1. The reference functions in `../reference/core.js` satisfy the protocol invariants
2. The Mathematical Closure Invariant holds across thousands of randomly-generated scenarios
3. The Symmetric Boundary Defense (v1.0.1) holds for all pathological inputs
4. The DST physical-layer behaves correctly for verified epoch constants

## Requirements

- Node.js ≥ 18 (uses built-in `node:test` and `node:assert`)
- No npm install required

## Run

```bash
# All tests (~15s, 120,000+ total assertions)
node --test tests/

# Individual suites
node --test tests/stress-closure.test.js        # ~2s, 10,000 runs
node --test tests/stress-dst.test.js            # ~1s, 4,000 runs
node --test tests/stress-pathological.test.js   # ~12s, 120,000+ runs
```

## Test Design

### stress-closure.test.js

Generates random valid day partitions and verifies the Mathematical Closure Invariant. Also tests the `checkClosure` utility function itself.

### stress-dst.test.js

Uses the frozen epoch constants in `../reference/epochs.js` to verify that `toLocalOffset()` correctly resolves:
- Spring-forward gap hours to VACUUM-equivalent offsets
- Fall-back fold hours to distinct offsets (5400 ≠ 9000)
- Non-integer timezone offsets to exact grid multiples

### stress-pathological.test.js

The 5-dimension pathological campaign. Tests the clamping and invariant-protection layer against adversarial inputs across all five stress axes described in whitepaper §3.3.

---

*Tests use the reference implementation only. The production scanline engine is not included in this repository.*
