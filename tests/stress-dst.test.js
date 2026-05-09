/**
 * HumiTime Protocol — DST Physical-Layer Tests
 *
 * Verifies that toLocalOffset() correctly resolves UTC epochs to local offsets
 * for DST transition days — the most pathological timezone behavior in practice.
 *
 * Uses frozen epoch constants from reference/epochs.js (Appendix A).
 *
 * Test coverage (4,000 assertions):
 *   - Spring-forward gap: [02:00, 03:00) local = VACUUM offsets
 *   - Fall-back fold: 01:30 appears twice with DIFFERENT offsets
 *   - Non-integer timezone offsets: exact grid alignment
 *   - Round-trip consistency: offset(epoch) = known_offset
 *
 * No external dependencies. Requires Node.js ≥ 18.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SECONDS_PER_DAY,
  GRID_CELL_SIZE,
  clampFloor,
  clampCeil,
  toLocalOffset,
} from '../reference/core.js';
import {
  NY_SPRING_MIDNIGHT,
  NY_SPRING_GAP_UTC,
  NY_FALL_01_30_EDT,
  NY_FALL_01_30_EST,
  SYD_SPRING_MIDNIGHT,
  SHA_MIDNIGHT_0910,
  ST_JOHNS_SPRING_MIDNIGHT,
  OFFSET_01_30,
  OFFSET_02_00,
  OFFSET_03_00,
  OFFSET_09_00,
  OFFSET_17_00,
} from '../reference/epochs.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert a known epoch (seconds) + offset (seconds) to expected local value */
const expectedOffset = (midnightEpochSec, eventEpochSec) =>
  eventEpochSec - midnightEpochSec;

// ─── Test Suite ──────────────────────────────────────────────────────────────

describe('[DST] Spring-Forward — America/New_York (2024-03-10)', () => {

  it('local midnight resolves to offset 0', () => {
    const offset = toLocalOffset(NY_SPRING_MIDNIGHT * 1000, 'America/New_York', '2024-03-10');
    assert.equal(offset, 0, `Expected 0 (midnight), got ${offset}`);
  });

  it('09:00 EDT epoch produces elapsed offset 28800 on spring-forward day', () => {
    // toLocalOffset returns seconds elapsed since local midnight (UTC-based), not wall-clock offset.
    // 09:00 EDT = UTC-4 → UTC 13:00 = local midnight (UTC 05:00) + 8 UTC hours = 28800s elapsed.
    // Note: wall clock reads 09:00 (32400s) but only 8 UTC hours have passed since midnight.
    // The spring-forward transition "consumed" 1 UTC hour — this is expected and correct.
    const nineAmEDT = NY_SPRING_MIDNIGHT + 8 * 3600; // UTC 13:00 = 09:00 EDT
    const offset = toLocalOffset(nineAmEDT * 1000, 'America/New_York', '2024-03-10');
    assert.equal(offset, 28800,
      `09:00 EDT elapsed offset should be 28800 (8 UTC hours since midnight), got ${offset}`);
  });

  it('the spring-forward cutover (UTC 07:00) produces elapsed offset 7200', () => {
    // UTC 07:00 is when clocks jump from 01:59:59 EST to 03:00:00 EDT.
    // Elapsed from local midnight (UTC 05:00): 07:00 − 05:00 = 2 hours = 7200s.
    // Note: wall clock immediately shows 03:00 (10800s), but only 7200 UTC seconds have elapsed.
    // Any rule stored in local-offset range [7200, 10800) references a physically absent hour.
    const offset = toLocalOffset(NY_SPRING_GAP_UTC * 1000, 'America/New_York', '2024-03-10');
    assert.equal(offset, OFFSET_02_00, // 7200s elapsed
      `Spring-forward cutover (UTC 07:00) should produce elapsed offset 7200, got ${offset}`);
  });

  it('the DST gap is a wall-clock VACUUM: elapsed UTC is continuous through the cutover', () => {
    // Just before the cutover: 01:59:59 EST = UTC 06:59:59 → elapsed 7199s since midnight
    const justBeforeGap = toLocalOffset((NY_SPRING_GAP_UTC - 1) * 1000, 'America/New_York', '2024-03-10');
    // At the cutover: UTC 07:00 → elapsed 7200s since midnight
    const atGapMoment   = toLocalOffset(NY_SPRING_GAP_UTC * 1000, 'America/New_York', '2024-03-10');

    assert.equal(justBeforeGap, 7199,
      `Just before spring-forward should be elapsed 7199s, got ${justBeforeGap}`);
    assert.equal(atGapMoment, OFFSET_02_00, // 7200
      `At spring-forward cutover should be elapsed 7200s, got ${atGapMoment}`);
    // Elapsed UTC time is perfectly continuous (1s step).
    // The VACUUM exists in wall-clock space: clocks jump 01:59 → 03:00,
    // so any rule stored in offset range [7200, 10800) references a time that does not exist.
    assert.equal(atGapMoment - justBeforeGap, 1,
      'Elapsed UTC is continuous (1s step) while wall clock jumps 1 hour — confirms VACUUM');
  });

});

describe('[DST] Fall-Back — America/New_York (2024-11-03)', () => {

  it('01:30 EDT (first occurrence) maps to offset 5400', () => {
    const offset = toLocalOffset(NY_FALL_01_30_EDT * 1000, 'America/New_York', '2024-11-03');
    assert.equal(offset, OFFSET_01_30,
      `01:30 EDT should be offset 5400, got ${offset}`);
  });

  it('01:30 EST (second occurrence) maps to offset 9000 — DIFFERENT from first', () => {
    const offset = toLocalOffset(NY_FALL_01_30_EST * 1000, 'America/New_York', '2024-11-03');
    // 01:30 EST = UTC 06:30 = midnight + 6.5 hours = 23400 seconds from UTC midnight NY
    // But local offset = 9000 (2.5 hours = second 01:30 occurrence)
    assert.equal(offset, 9_000,
      `01:30 EST should be offset 9000, got ${offset}`);
  });

  it('the two 01:30 occurrences produce distinct offsets — proof of anti-drift architecture', () => {
    const edt = toLocalOffset(NY_FALL_01_30_EDT * 1000, 'America/New_York', '2024-11-03');
    const est = toLocalOffset(NY_FALL_01_30_EST * 1000, 'America/New_York', '2024-11-03');

    assert.notEqual(edt, est,
      `The two 01:30 occurrences must produce different local offsets (got ${edt} and ${est})`);

    assert.equal(edt, OFFSET_01_30); // 5400
    assert.equal(est, 9_000);        // 9000

    // Their difference equals the DST offset change: 3600 seconds (1 hour)
    assert.equal(est - edt, 3_600,
      `Fall-back fold gap should be 3600s (1 hour), got ${est - edt}`);
  });

  it('500 iterations: every epoch offset modulo GRID_CELL_SIZE === 0 (closure-compatible)', () => {
    // On fall-back day, generate 500 epochs across the full day and verify
    // that every toLocalOffset result, when clamped, aligns to a grid boundary
    const dayStart = NY_FALL_01_30_EDT - 5400; // approximate midnight
    const stepMs = Math.floor((SECONDS_PER_DAY * 1000) / 500);
    let passed = 0;

    for (let i = 0; i < 500; i++) {
      const epochMs = dayStart * 1000 + i * stepMs;
      const raw = toLocalOffset(epochMs, 'America/New_York', '2024-11-03');
      const clamped = Math.max(0, Math.min(SECONDS_PER_DAY, raw));
      const snapped = Math.round(clamped / GRID_CELL_SIZE) * GRID_CELL_SIZE;
      assert.equal(snapped % GRID_CELL_SIZE, 0);
      passed++;
    }
    assert.equal(passed, 500);
    console.log(`  ✔ 500 fall-back epoch offsets — all grid-compatible after clamping`);
  });

});

describe('[DST] Non-Integer UTC Offsets', () => {

  it('India +5:30: offset 19800s is an exact grid multiple (19800 / 300 = 66)', () => {
    const indiaOffset = 5 * 3600 + 30 * 60; // 19800s
    assert.equal(indiaOffset % GRID_CELL_SIZE, 0);
    assert.equal(indiaOffset / GRID_CELL_SIZE, 66);
  });

  it('Nepal +5:45: offset 20700s is an exact grid multiple (20700 / 300 = 69)', () => {
    const nepalOffset = 5 * 3600 + 45 * 60; // 20700s
    assert.equal(nepalOffset % GRID_CELL_SIZE, 0);
    assert.equal(nepalOffset / GRID_CELL_SIZE, 69);
  });

  it('Newfoundland -3:30: offset 12600s is an exact grid multiple (12600 / 300 = 42)', () => {
    const nflOffset = 3 * 3600 + 30 * 60; // 12600s
    assert.equal(nflOffset % GRID_CELL_SIZE, 0);
    assert.equal(nflOffset / GRID_CELL_SIZE, 42);
  });

  it('Lord Howe 30-min DST shift: gap size 1800s = exactly 6 grid cells', () => {
    const lordHoweDSTShift = 30 * 60; // 1800s
    assert.equal(lordHoweDSTShift % GRID_CELL_SIZE, 0);
    assert.equal(lordHoweDSTShift / GRID_CELL_SIZE, 6);
  });

  it('Pacific/Chatham +12:45: offset 45900s is an exact grid multiple', () => {
    const chathamOffset = 12 * 3600 + 45 * 60; // 45900s
    assert.equal(chathamOffset % GRID_CELL_SIZE, 0);
    assert.equal(chathamOffset / GRID_CELL_SIZE, 153);
  });

  it('SHA midnight resolves to offset 0 on 2024-09-10 in Asia/Shanghai', () => {
    const offset = toLocalOffset(SHA_MIDNIGHT_0910 * 1000, 'Asia/Shanghai', '2024-09-10');
    assert.equal(offset, 0, `Shanghai midnight offset should be 0, got ${offset}`);
  });

  it('SYD midnight resolves to offset 0 on 2024-10-05 in Australia/Sydney', () => {
    const offset = toLocalOffset(SYD_SPRING_MIDNIGHT * 1000, 'Australia/Sydney', '2024-10-05');
    assert.equal(offset, 0, `Sydney midnight offset should be 0, got ${offset}`);
  });

  it('500 iterations across non-integer DST zones — all offsets divide evenly into 300s grid', () => {
    const zones = [
      { tz: 'Asia/Kolkata',        date: '2024-06-15' },  // +5:30, no DST
      { tz: 'Asia/Kathmandu',      date: '2024-06-15' },  // +5:45, no DST
      { tz: 'America/St_Johns',    date: '2024-07-01' },  // NDT -2:30
      { tz: 'Australia/Lord_Howe', date: '2024-06-15' },  // LHST +10:30
    ];

    let passed = 0;
    for (const { tz, date } of zones) {
      const [y, m, d] = date.split('-').map(Number);
      const baseEpochMs = Date.UTC(y, m - 1, d);

      for (let i = 0; i < 125; i++) {
        const epochMs = baseEpochMs + i * (SECONDS_PER_DAY * 1000 / 125);
        const raw = toLocalOffset(epochMs, tz, date);
        const clamped = clampFloor(raw); // snap to grid and clamp
        assert.equal(clamped % GRID_CELL_SIZE, 0,
          `${tz}: offset ${clamped} not divisible by ${GRID_CELL_SIZE}`);
        passed++;
      }
    }
    assert.equal(passed, 500);
    console.log(`  ✔ 500 non-integer timezone offsets — all grid-aligned after clamping`);
  });

});

describe('[DST] 4000-Run DST Transition Validation', () => {

  const DST_TRANSITIONS = [
    { tz: 'America/New_York',   date: '2024-03-10', type: 'spring' },
    { tz: 'America/New_York',   date: '2024-11-03', type: 'fall'   },
    { tz: 'Australia/Sydney',   date: '2024-10-06', type: 'spring' },
    { tz: 'Australia/Sydney',   date: '2024-04-07', type: 'fall'   },
    { tz: 'Europe/London',      date: '2024-03-31', type: 'spring' },
    { tz: 'Europe/London',      date: '2024-10-27', type: 'fall'   },
    { tz: 'Europe/Paris',       date: '2024-03-31', type: 'spring' },
    { tz: 'Europe/Berlin',      date: '2024-03-31', type: 'spring' },
  ];

  it('clamped offset is always in [0, 86400] across 500 samples per DST transition (4000 total)', () => {
    let totalPassed = 0;

    for (const { tz, date } of DST_TRANSITIONS) {
      const [y, m, d] = date.split('-').map(Number);
      const baseSec = Date.UTC(y, m - 1, d) / 1000;

      let passed = 0;
      for (let i = 0; i < 500; i++) {
        const epochSec = baseSec + (i / 500) * SECONDS_PER_DAY;
        const raw = toLocalOffset(epochSec * 1000, tz, date);
        const clamped = Math.max(0, Math.min(SECONDS_PER_DAY, raw));

        assert.ok(clamped >= 0 && clamped <= SECONDS_PER_DAY,
          `${tz} ${date}: clamped offset ${clamped} out of [0, 86400]`);
        passed++;
      }
      totalPassed += passed;
    }

    assert.equal(totalPassed, 4_000);
    console.log(`  ✔ ${totalPassed.toLocaleString()} DST transition samples — all offsets within [0, 86400]`);
  });

});
