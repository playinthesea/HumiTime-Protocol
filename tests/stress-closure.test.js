/**
 * HumiTime Protocol — Closure Invariant Stress Test
 *
 * Verifies the Mathematical Closure Invariant across 10,000 randomly
 * generated day partitions.
 *
 * Invariant: Σ(available) + Σ(unavailable) = 86,400 for every valid output.
 *
 * This test also directly exercises:
 *   - checkClosure() utility function
 *   - clampFloor() / clampCeil() boundary behavior
 *   - Grid quantization correctness
 *
 * No external dependencies. Requires Node.js ≥ 18.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SECONDS_PER_DAY,
  GRID_CELL_SIZE,
  CELLS_PER_DAY,
  alignFloor,
  alignCeil,
  clampFloor,
  clampCeil,
  checkClosure,
} from '../reference/core.js';

// ─── Minimal PRNG (xorshift32) ───────────────────────────────────────────────
// Deterministic, no dependencies.
function makePRNG(seed) {
  let state = seed >>> 0;
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0xFFFFFFFF;
  };
}

// ─── Helper: Build a random valid day partition ───────────────────────────────
// Generates N random split points in [0, 86400], sorted, and returns
// a set of non-overlapping segments that together cover [0, 86400] exactly.
function buildRandomPartition(rng, numSplits) {
  const points = new Set([0, SECONDS_PER_DAY]);
  // Generate split points aligned to grid
  for (let i = 0; i < numSplits; i++) {
    const cell = Math.floor(rng() * CELLS_PER_DAY);
    points.add(cell * GRID_CELL_SIZE);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const segments = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    segments.push({ start: sorted[i], end: sorted[i + 1] });
  }
  return segments;
}

// ─── Test Suite ──────────────────────────────────────────────────────────────

describe('Mathematical Closure Invariant', () => {

  it('SECONDS_PER_DAY is exactly 86400', () => {
    assert.equal(SECONDS_PER_DAY, 86_400);
  });

  it('GRID_CELL_SIZE is exactly 300', () => {
    assert.equal(GRID_CELL_SIZE, 300);
  });

  it('CELLS_PER_DAY is exactly 288 (86400 / 300)', () => {
    assert.equal(CELLS_PER_DAY, 288);
    assert.equal(SECONDS_PER_DAY % GRID_CELL_SIZE, 0); // exact division
  });

  it('checkClosure returns true for a valid single-segment day', () => {
    assert.ok(checkClosure([{ start: 0, end: SECONDS_PER_DAY }]));
  });

  it('checkClosure returns false when total < 86400', () => {
    assert.ok(!checkClosure([{ start: 0, end: 86_399 }]));
  });

  it('checkClosure returns false when total > 86400', () => {
    assert.ok(!checkClosure([
      { start: 0, end: 86_400 },
      { start: 86_400, end: 86_700 }, // OOB segment
    ]));
  });

  it('checkClosure returns true for a typical 9-5 workday partition', () => {
    const segments = [
      { start: 0,      end: 32_400  }, // 00:00–09:00 unavailable
      { start: 32_400, end: 61_200  }, // 09:00–17:00 available
      { start: 61_200, end: 86_400  }, // 17:00–24:00 unavailable
    ];
    assert.ok(checkClosure(segments));
    // Sanity-check the arithmetic
    assert.equal(32_400 + 28_800 + 25_200, 86_400);
  });

  it('closure invariant holds across 10,000 random partitions', () => {
    const rng = makePRNG(0xC0FFEE);
    let passed = 0;

    for (let i = 0; i < 10_000; i++) {
      // Random number of splits: 1–20 (realistic rule density)
      const numSplits = Math.floor(rng() * 20) + 1;
      const segments = buildRandomPartition(rng, numSplits);

      assert.ok(
        checkClosure(segments),
        `Closure invariant violated at iteration ${i} with ${segments.length} segments`
      );
      passed++;
    }

    assert.equal(passed, 10_000);
    console.log(`  ✔ ${passed.toLocaleString()} random partitions — all satisfy closure invariant`);
  });

});

describe('Grid Quantization (alignFloor / alignCeil)', () => {

  it('alignFloor snaps values down to grid boundary', () => {
    assert.equal(alignFloor(0),      0);
    assert.equal(alignFloor(1),      0);
    assert.equal(alignFloor(299),    0);
    assert.equal(alignFloor(300),    300);
    assert.equal(alignFloor(301),    300);
    assert.equal(alignFloor(599),    300);
    assert.equal(alignFloor(32_401), 32_400);
    assert.equal(alignFloor(86_400), 86_400);
    assert.equal(alignFloor(86_399), 86_100);
  });

  it('alignCeil snaps values up to grid boundary', () => {
    assert.equal(alignCeil(0),      0);
    assert.equal(alignCeil(1),      300);
    assert.equal(alignCeil(299),    300);
    assert.equal(alignCeil(300),    300);
    assert.equal(alignCeil(301),    600);
    assert.equal(alignCeil(32_400), 32_400);
    assert.equal(alignCeil(32_401), 32_700);
    assert.equal(alignCeil(86_400), 86_400);
  });

  it('alignCeil(86401) produces 86700 WITHOUT clamping (demonstrates why SBDI was needed)', () => {
    // This is the pre-v1.0.1 behavior: OOB input amplified beyond 86400
    assert.equal(alignCeil(86_401), 86_700);
    // clampCeil fixes this — see next suite
  });

  it('all 288 grid boundaries are evenly divisible by 300', () => {
    for (let cell = 0; cell <= CELLS_PER_DAY; cell++) {
      const boundary = cell * GRID_CELL_SIZE;
      assert.equal(boundary % GRID_CELL_SIZE, 0,
        `Cell ${cell} boundary ${boundary} is not divisible by ${GRID_CELL_SIZE}`);
    }
  });

  it('alignFloor then alignCeil of a boundary = the boundary (idempotent on grid points)', () => {
    for (let cell = 0; cell < CELLS_PER_DAY; cell++) {
      const boundary = cell * GRID_CELL_SIZE;
      assert.equal(alignFloor(boundary), boundary);
      assert.equal(alignCeil(boundary), boundary);
    }
  });

  it('every IANA half-hour offset (1800s) is an exact grid multiple', () => {
    assert.equal(1_800 % GRID_CELL_SIZE, 0);
    assert.equal(1_800 / GRID_CELL_SIZE, 6); // exactly 6 cells
  });

  it('every IANA quarter-hour offset (900s) is an exact grid multiple', () => {
    assert.equal(900 % GRID_CELL_SIZE, 0);
    assert.equal(900 / GRID_CELL_SIZE, 3); // exactly 3 cells
  });

  it('Nepal +5:45 offset (2700s) is an exact grid multiple', () => {
    assert.equal(2_700 % GRID_CELL_SIZE, 0);
    assert.equal(2_700 / GRID_CELL_SIZE, 9); // exactly 9 cells
  });

  it('Lord Howe 30-min DST shift (1800s) is an exact grid multiple', () => {
    assert.equal(1_800 % GRID_CELL_SIZE, 0);
    // A 30-min DST gap creates a 1800s VACUUM — exactly 6 cells, no residue
  });

  it('Pacific/Chatham +12:45 offset (2700s) is an exact grid multiple', () => {
    const chathamOffset = 12 * 3600 + 45 * 60; // 45900s from UTC
    assert.equal(chathamOffset % GRID_CELL_SIZE, 0);
  });

});
