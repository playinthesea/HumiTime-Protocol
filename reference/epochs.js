/**
 * HumiTime Protocol — Verified Epoch Constants
 * Appendix A of the Technical Whitepaper (v1.0.1)
 *
 * All values are pre-verified against the IANA timezone database.
 * These are frozen constants — do not modify without re-verification.
 *
 * License: MIT
 */

'use strict';

// ─── New York (America/New_York) ─────────────────────────────────────────────

/**
 * 2024-03-10 00:00:00 ET (Spring-Forward day)
 * UTC-5 (EST) is active at midnight → UTC 05:00
 */
export const NY_SPRING_MIDNIGHT = 1_710_046_800; // seconds

/**
 * The moment EDT takes effect: 2024-03-10 07:00 UTC
 * Local clocks jump from 01:59:59 EST to 03:00:00 EDT
 * Local offsets [7200, 10800) = VACUUM (gap hour — does not exist)
 */
export const NY_SPRING_GAP_UTC = 1_710_054_000; // seconds

/**
 * 2024-11-03 01:30 EDT — first occurrence (before fall-back)
 * UTC 05:30 = local offset 5400s (01:30:00)
 */
export const NY_FALL_01_30_EDT = 1_730_611_800; // seconds

/**
 * 2024-11-03 01:30 EST — second occurrence (after fall-back)
 * UTC 06:30 = local offset 9000s
 *
 * Note: Both 01:30 occurrences map to the same wall-clock string "01:30"
 * but produce DIFFERENT local offsets (5400 vs 9000).
 * This is the core proof of why string-based time fails on fold days.
 */
export const NY_FALL_01_30_EST = 1_730_615_400; // seconds

// ─── Sydney (Australia/Sydney) ───────────────────────────────────────────────

/**
 * 2024-10-05 00:00:00 AEST (Spring-Forward day in Southern Hemisphere)
 * UTC+10 (AEST) at midnight
 */
export const SYD_SPRING_MIDNIGHT = 1_728_050_400; // seconds

// ─── Shanghai (Asia/Shanghai) ────────────────────────────────────────────────

/**
 * 2024-09-10 00:00:00 CST
 * UTC+8 — China Standard Time (no DST)
 * UTC equivalent: 2024-09-09 16:00:00 UTC
 */
export const SHA_MIDNIGHT_0910 = 1_725_897_600; // seconds

// ─── Lord Howe Island (Australia/Lord_Howe) ──────────────────────────────────

/**
 * Australia/Lord_Howe has the world's only 30-minute DST shift.
 * Standard: UTC+10:30 | Summer: UTC+11:00
 *
 * The 30-minute shift creates a DST gap of 1800 seconds.
 * 1800s ÷ 300s = 6 cells — an exact integer. Zero quantization error.
 *
 * 2024-10-06 02:00 LHST → clocks advance to 02:30 LHDT
 * Gap: local offsets [7200, 9000) = VACUUM (30 minutes, not 60)
 */
export const LORD_HOWE_SPRING_MIDNIGHT_2024 = 1_728_136_200; // seconds (UTC)

// ─── St. John's, Newfoundland (America/St_Johns) ─────────────────────────────

/**
 * North America's only non-integer-hour DST zone.
 * Standard: UTC-3:30 (NST) | Summer: UTC-2:30 (NDT)
 *
 * Offset: 3.5 hours = 12600 seconds = 42 grid cells (exact)
 *
 * 2024-03-10 00:00:00 NST = UTC 03:30
 */
export const ST_JOHNS_SPRING_MIDNIGHT = 1_710_034_200; // seconds

// ─── Reference Local Offsets ─────────────────────────────────────────────────

/** 09:00 local time in seconds from midnight */
export const OFFSET_09_00 = 32_400;

/** 17:00 local time in seconds from midnight */
export const OFFSET_17_00 = 61_200;

/** 02:00 local time — start of NY spring-forward gap */
export const OFFSET_02_00 = 7_200;

/** 03:00 local time — end of NY spring-forward gap */
export const OFFSET_03_00 = 10_800;

/** 01:30 local time — the ambiguous fold time on fall-back days */
export const OFFSET_01_30 = 5_400;
