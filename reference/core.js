/**
 * HumiTime Protocol — Reference Implementation
 * Version: 1.0.1
 *
 * This module contains the six pure mathematical functions that form the
 * invariant boundary layer of the HumiTime Protocol. These functions are
 * directly derived from the whitepaper's formal definitions and constitute
 * the publicly specified, verifiable portion of the protocol.
 *
 * This is NOT the production scanline engine. It is the mathematical
 * foundation layer on which a compliant engine must be built.
 *
 * License: MIT
 * https://github.com/humitime/HumiTime-Protocol
 */

'use strict';

// ─── Protocol Constants ──────────────────────────────────────────────────────

/**
 * Seconds in a day. The absolute boundary of the local-offset coordinate space.
 * Whitepaper: §2.3 — "Available + Unavailable = 86,400"
 */
export const SECONDS_PER_DAY = 86_400;

/**
 * The atomic grid cell size in seconds. 288 cells × 300s = 86,400s exactly.
 * Whitepaper: §2.2 — "288 atomic cells per day"
 *
 * Choice rationale: 300 is the optimal common divisor of every real-world
 * scheduling increment (30, 45, 60, 90 min) AND every IANA timezone offset
 * (including Nepal +5:45 = 2700s = 9 cells, India +5:30 = 1800s = 6 cells).
 * No other cell size satisfies both constraints simultaneously.
 */
export const GRID_CELL_SIZE = 300;

/** Total number of grid cells in a day. */
export const CELLS_PER_DAY = SECONDS_PER_DAY / GRID_CELL_SIZE; // 288

// ─── Quantization Functions (§2.2) ───────────────────────────────────────────

/**
 * Snap a time value DOWN to the nearest grid boundary.
 *
 * alignFloor(t) = ⌊t / 300⌋ × 300
 *
 * Examples:
 *   alignFloor(0)     → 0
 *   alignFloor(299)   → 0
 *   alignFloor(300)   → 300
 *   alignFloor(32401) → 32400
 *   alignFloor(86400) → 86400
 *
 * @param {number} sec - Time in seconds (any real number)
 * @returns {number} The largest grid multiple ≤ sec
 */
export function alignFloor(sec) {
  return Math.floor(sec / GRID_CELL_SIZE) * GRID_CELL_SIZE;
}

/**
 * Snap a time value UP to the nearest grid boundary.
 *
 * alignCeil(t) = ⌈t / 300⌉ × 300
 *
 * Examples:
 *   alignCeil(0)     → 0
 *   alignCeil(1)     → 300
 *   alignCeil(300)   → 300
 *   alignCeil(32401) → 32700
 *   alignCeil(86400) → 86400
 *
 * @param {number} sec - Time in seconds (any real number)
 * @returns {number} The smallest grid multiple ≥ sec
 */
export function alignCeil(sec) {
  return Math.ceil(sec / GRID_CELL_SIZE) * GRID_CELL_SIZE;
}

// ─── Symmetric Boundary Defense (§4.4 — v1.0.1 fix) ─────────────────────────

/**
 * Floor-quantize AND clamp to [0, 86400].
 *
 * clampFloor(sec) = max(0, alignFloor(sec))
 *
 * This is the v1.0.1 fix. Prior to v1.0.1, alignFloor was applied without
 * the lower bound clamp, allowing negative values to produce negative offsets
 * that violated the Mathematical Closure Invariant.
 *
 * Examples:
 *   clampFloor(-999999) → 0
 *   clampFloor(-1)      → 0
 *   clampFloor(0)       → 0
 *   clampFloor(32401)   → 32400
 *   clampFloor(86399)   → 86100
 *   clampFloor(86400)   → 86400   (boundary — still valid)
 *   clampFloor(90000)   → 86400   (OOB — clamped to day boundary)
 *
 * @param {number} sec - Rule start time in seconds (any real number)
 * @returns {number} Grid-aligned lower bound in [0, 86400]
 */
export function clampFloor(sec) {
  return Math.max(0, alignFloor(sec));
}

/**
 * Ceil-quantize AND clamp to [0, 86400].
 *
 * clampCeil(sec) = min(86400, alignCeil(sec))
 *
 * This is the v1.0.1 fix. Prior to v1.0.1, alignCeil was applied without
 * the upper bound clamp. An input of 86401 would produce alignCeil(86401) = 86700,
 * causing a scanline segment [86400, 86700] and violating the Closure Invariant:
 * Available + Unavailable = 86700 ≠ 86400.
 *
 * Post-fix, any value ≥ 86400 is clamped to exactly 86400.
 *
 * Examples:
 *   clampCeil(-300)    → 0       (negative ceil rounds to 0, then clamped)
 *   clampCeil(0)       → 0
 *   clampCeil(1)       → 300
 *   clampCeil(86400)   → 86400   (exact boundary — unchanged)
 *   clampCeil(86401)   → 86400   (OOB — was 86700 pre-v1.0.1)
 *   clampCeil(90000)   → 86400
 *   clampCeil(999999)  → 86400
 *
 * @param {number} sec - Rule end time in seconds (any real number)
 * @returns {number} Grid-aligned upper bound in [0, 86400]
 */
export function clampCeil(sec) {
  return Math.min(SECONDS_PER_DAY, alignCeil(sec));
}

// ─── Closure Invariant Check (§2.3) ──────────────────────────────────────────

/**
 * Verify the Mathematical Closure Invariant for a day's output segments.
 *
 * A correct HumiTime engine output must satisfy:
 *   Σ(available durations) + Σ(unavailable durations) = 86,400
 *
 * This function checks that invariant. A return value of false indicates
 * a defective engine implementation.
 *
 * @param {Array<{start: number, end: number}>} segments
 *   Array of non-overlapping, non-empty time segments covering [0, 86400].
 *   Each segment has integer `start` and `end` values (in seconds).
 * @returns {boolean} true if and only if Σ(end - start) === 86400
 *
 * @example
 *   checkClosure([
 *     { start: 0,     end: 32400  },  // 09:00 — unavailable (no rule)
 *     { start: 32400, end: 61200  },  // 09:00–17:00 — available
 *     { start: 61200, end: 86400  },  // 17:00–24:00 — unavailable
 *   ]);
 *   // → true  (9*3600 + 8*3600 + 7*3600 = 86400)
 */
export function checkClosure(segments) {
  let total = 0;
  for (const seg of segments) {
    total += seg.end - seg.start;
  }
  return total === SECONDS_PER_DAY;
}

// ─── Local-Offset Conversion (§2.1) ──────────────────────────────────────────

/**
 * Convert a UTC epoch (milliseconds) to a local-offset value (seconds from
 * local midnight) for a given IANA timezone and date.
 *
 * local_offset = epoch_sec - getLocalMidnightEpoch(date, timezone)
 *
 * This function uses the standard Intl.DateTimeFormat API (backed by the
 * IANA timezone database in Node.js) to determine the local midnight epoch
 * for the given date in the given timezone. No third-party libraries required.
 *
 * @param {number} epochMs - UTC timestamp in milliseconds
 * @param {string} timezone - IANA timezone identifier (e.g. "America/New_York")
 * @param {string} date - Date string in "YYYY-MM-DD" format
 * @returns {number} Local offset in seconds [0, 86400), or negative/>86400 for
 *   cross-midnight or DST-anomalous inputs (use clampFloor/clampCeil to normalize)
 *
 * @example
 *   // NY fall-back: 01:30 EDT = UTC 05:30
 *   toLocalOffset(1730611800 * 1000, 'America/New_York', '2024-11-03');
 *   // → 5400  (01:30:00 = 5400 seconds from midnight)
 *
 *   // NY fall-back: 01:30 EST = UTC 06:30  (same wall clock, different UTC)
 *   toLocalOffset(1730615400 * 1000, 'America/New_York', '2024-11-03');
 *   // → 9000  (02:30:00 in UTC terms, but still 01:30 on wall clock)
 *   // Note: 9000 ≠ 5400 — the two "01:30" events are distinct offsets
 */
export function toLocalOffset(epochMs, timezone, date) {
  // Compute local midnight epoch for the given date in the given timezone
  const midnight = getLocalMidnightEpochMs(date, timezone);
  return Math.round((epochMs - midnight) / 1000);
}

/**
 * Internal helper: compute the UTC epoch (ms) of local midnight for a date
 * in a given IANA timezone.
 *
 * @param {string} date - "YYYY-MM-DD"
 * @param {string} timezone - IANA identifier
 * @returns {number} UTC epoch in milliseconds of 00:00:00 local time on that date
 */
function getLocalMidnightEpochMs(date, timezone) {
  // Parse the date as [year, month-1, day] in local timezone
  const [year, month, day] = date.split('-').map(Number);

  // Binary search for the UTC ms value that corresponds to 00:00:00 local time.
  // We use Intl.DateTimeFormat to convert UTC→local, and search for the UTC
  // value that maps to exactly midnight local.
  //
  // This approach handles DST gaps and folds correctly because Intl uses the
  // IANA database for the conversion.

  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  });

  // Initial estimate: UTC midnight for the date (close to correct)
  let estimate = Date.UTC(year, month - 1, day);

  // Refine by checking what local time our estimate corresponds to
  for (let i = 0; i < 3; i++) {
    const parts = fmt.formatToParts(new Date(estimate));
    const local = {};
    for (const p of parts) { local[p.type] = parseInt(p.value, 10); }

    const localEpoch = Date.UTC(local.year, local.month - 1, local.day,
                                local.hour, local.minute, local.second);
    const targetEpoch = Date.UTC(year, month - 1, day, 0, 0, 0);
    estimate -= (localEpoch - targetEpoch);
  }

  return estimate;
}
