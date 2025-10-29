/**
 * Purpose:
 *   Final daily OEE report generator for Question 3.
 *
 * Description:
 *   This script produces the per-equipment, per-day OEE table required by the spec.
 *   For each equipment_id and each production day:
 *     - Availability (A) is taken from status.json only (DOWN, RUNNING, IDLE).
 *     - Performance (P) is computed from planned vs actual cycle time.
 *     - Quality (Q) is computed from good units vs total actual units.
 *     - OEE = A * P * Q.
 *
 *   Then, each OEE value is mapped into an OEE category band:
 *     Bad / Minimum / Good / Recommended / Excellent.
 *
 *   The output table looks like:
 *
 *   Equipment | Date       | A      | P      | Q      | OEE    | Category
 *   ----------------------------------------------------------------------
 *   1         | 2024-12-01 | 0.86   | 0.95   | 0.98   | 0.80   | Recommended
 *
 * Data sources:
 *   - production.json      → production windows (start/end, qty, etc)
 *   - status.json          → equipment status timeline (RUNNING / IDLE / DOWN / OFFLINE)
 *
 * Internal modules involved:
 *   - prepareProductionWindows.js (Milestone 5)
 *   - availabilityFromStatus.js   (Milestone 6)
 *   - dailyMetrics.js             (Milestone 7)
 *
 * How to run:
 *   node src/oeeCalculation.js
 *
 * This file is also used later in README and in the final submission zip.
 */

const {
  main: buildProductionWindows
} = require('./oee/prepareProductionWindows');

const {
  main: buildAvailabilityDaily
} = require('./oee/availabilityFromStatus');

const {
  main: computeDailyMetrics
} = require('./oee/dailyMetrics');

/**
 * classifyOEE
 *
 * Map an OEE numeric value (0..1) into one of the required textual categories.
 * The ranges are inclusive on the upper bound and follow the problem statement:
 *
 *   Bad:         0 ≤ OEE ≤ 0.50
 *   Minimum:     0.50 < OEE ≤ 0.60
 *   Good:        0.60 < OEE ≤ 0.75
 *   Recommended: 0.75 < OEE ≤ 0.85
 *   Excellent:   0.85 < OEE ≤ 1.00
 *
 * Returns a string.
 */
function classifyOEE(oee) {
  if (oee == null || Number.isNaN(oee)) {
    return 'N/A';
  }

  if (oee <= 0.50) {
    return 'Bad';
  }
  if (oee <= 0.60) {
    return 'Minimum';
  }
  if (oee <= 0.75) {
    return 'Good';
  }
  if (oee <= 0.85) {
    return 'Recommended';
  }
  return 'Excellent';
}

/**
 * formatNumber
 *
 * Helper to print numeric metrics in aligned, human-friendly fixed precision.
 * If the value is null/undefined, prints '-' to indicate "not available".
 */
function formatNumber(value) {
  if (value == null || Number.isNaN(value)) {
    return '-';
  }
  return value.toFixed(4);
}

/**
 * printDailyOeeTable
 *
 * Render the final OEE table to stdout.
 * Expects dailyStats in the form:
 *
 *   dailyStats[equipmentId][dayKey] = {
 *     A_value: <number>,   // from Availability (0..1)
 *     P: <number|null>,    // Performance ratio (0..1) or null if cannot compute
 *     Q: <number|null>,    // Quality ratio (0..1) or null if cannot compute
 *     OEE: <number|null>   // A * P * Q or null if any piece missing
 *   }
 *
 * Notes:
 * - Only prints days that exist in dailyStats for that equipment.
 * - Assumes dailyStats has already excluded "No Production" days.
 */
function printDailyOeeTable(dailyStats) {
  console.log('=== DAILY OEE SUMMARY (A, P, Q, OEE, Category) ===');
  console.log('Equipment | Date       | A      | P      | Q      | OEE    | Category');
  console.log('------------------------------------------------------------------------');

  // Sort equipment IDs numerically for stable output
  const equipmentIds = Object.keys(dailyStats)
    .map(id => Number(id))
    .sort((a, b) => a - b);

  for (const eqId of equipmentIds) {
    const eqKey = String(eqId);
    const perDayMap = dailyStats[eqKey];
    if (!perDayMap) continue;

    // Sort dates ascending
    const dayKeys = Object.keys(perDayMap).sort();

    for (const dayKey of dayKeys) {
      const metrics = perDayMap[dayKey];
      if (!metrics) continue;

      const { A_value, P, Q, OEE } = metrics;
      const category = classifyOEE(OEE);

      // Prepare fixed-width-ish columns
      const line = [
        eqKey.padEnd(9, ' '),
        dayKey.padEnd(11, ' '),
        formatNumber(A_value).padEnd(6, ' '),
        formatNumber(P).padEnd(6, ' '),
        formatNumber(Q).padEnd(6, ' '),
        formatNumber(OEE).padEnd(7, ' '),
        category
      ].join(' | ');

      console.log(line);
    }
  }

  console.log(); // extra newline
}

/**
 * main
 *
 * High-level orchestration:
 *   1. Build production windows grouped per equipment per day.
 *   2. Build availability per equipment per day (A components + A_value).
 *   3. Combine them into full daily metrics (A, P, Q, OEE).
 *   4. Print final categorized OEE table.
 *
 * Returns dailyStats for potential reuse/testing.
 */
function main() {
  // 1. Production windows (Milestone 5)
  const productionByEquipmentDay = buildProductionWindows();

  // 2. Availability timeline intersected with production (Milestone 6)
  const availabilityByEquipmentDay = buildAvailabilityDaily();

  // 3. Full per-day metrics A/P/Q/OEE (Milestone 7)
  //    computeDailyMetrics is expected to:
  //    - take productionByEquipmentDay and availabilityByEquipmentDay
  //    - return dailyStats[equipmentId][dayKey] with A_value, P, Q, OEE
  const dailyStats = computeDailyMetrics(
    productionByEquipmentDay,
    availabilityByEquipmentDay
  );

  // 4. Final table for milestone 8 (adds Category)
  printDailyOeeTable(dailyStats);

  return dailyStats;
}

// Execute when called directly via node
if (require.main === module) {
  main();
}

module.exports = {
  main,
  classifyOEE,
  printDailyOeeTable
};
