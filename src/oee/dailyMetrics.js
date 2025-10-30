/**
 * Purpose:
 *   Enrich per-day metrics for each equipment with:
 *     - Performance (P)
 *     - Quality (Q)
 *     - OEE = A * P * Q
 *
 * Context:
 *   Availability (A) is already computed in availabilityFromStatus.js:
 *     dailyStats[equipmentId][dayKey] = {
 *       A_part: { sumRun, sumIdle, sumDown },
 *       A_value: number|null
 *     }
 *
 *   Production windows per day per equipment were prepared in
 *   prepareProductionWindows.js, each window describing:
 *     start, end, plannedDurationSec, plannedQty, actualQty, defectQty
 *
 * What this module does:
 *   1. Aggregate production windows per equipment/day.
 *   2. Compute:
 *        P_day (Performance)
 *        Q_day (Quality)
 *        OEE_day = A_day * P_day * Q_day
 *   3. Attach P, Q, and OEE into dailyStats.
 *
 * After running main(), dailyStats[equipmentId][dayKey] will look like:
 *   {
 *     A_part: { ... },
 *     A_value: <number|null>,
 *     P: <number|null>,
 *     Q: <number|null>,
 *     OEE: <number|null>
 *   }
 *
 * This script also prints a summary table (equipment/date/A/P/Q/OEE)
 * for visual inspection and later documentation.
 */

const {
  main: buildProductionWindows
} = require('./prepareProductionWindows');

const {
  main: buildAvailabilityDaily
} = require('./availabilityFromStatus');

/**
 * secondsBetween
 *
 * Helper to get duration in seconds between two Date objects.
 */
function secondsBetween(d1, d2) {
  const ms = d2.getTime() - d1.getTime();
  return ms / 1000;
}

/**
 * aggregateDayProduction
 *
 * Given an array of production windows for a single equipment on a single day:
 *   [
 *     {
 *       start: Date,
 *       end: Date,
 *       plannedDurationSec: number,
 *       plannedQty: number,
 *       actualQty: number,
 *       defectQty: number
 *     },
 *     ...
 *   ]
 *
 * Return aggregate metrics:
 *   {
 *     totalPlannedDurationSec,
 *     totalPlannedQty,
 *     totalActualDurationSec,
 *     totalActualQty,
 *     totalDefectQty
 *   }
 */
function aggregateDayProduction(windowsForThatDay) {
  let totalPlannedDurationSec = 0;
  let totalPlannedQty = 0;
  let totalActualDurationSec = 0;
  let totalActualQty = 0;
  let totalDefectQty = 0;

  for (const w of windowsForThatDay) {
    totalPlannedDurationSec += Number(w.plannedDurationSec) || 0;
    totalPlannedQty += Number(w.plannedQty) || 0;

    // actual duration is from timestamps, not from plannedDurationSec
    totalActualDurationSec += secondsBetween(w.start, w.end);

    totalActualQty += Number(w.actualQty) || 0;
    totalDefectQty += Number(w.defectQty) || 0;
  }

  return {
    totalPlannedDurationSec,
    totalPlannedQty,
    totalActualDurationSec,
    totalActualQty,
    totalDefectQty
  };
}

/**
 * computePerformanceP
 *
 * Compute P_day based on aggregated daily production:
 *
 *   IdealCycleTime_day  = totalPlannedDurationSec / totalPlannedQty
 *   ActualCycleTime_day = totalActualDurationSec  / totalActualQty
 *   P_day               = IdealCycleTime_day / ActualCycleTime_day
 *
 * - Clip P_day to 1 if > 1.
 * - If denominator(s) invalid (e.g. totalActualQty === 0), return null.
 */
function computePerformanceP(agg) {
  const {
    totalPlannedDurationSec,
    totalPlannedQty,
    totalActualDurationSec,
    totalActualQty
  } = agg;

  if (totalPlannedQty <= 0) return null;
  if (totalActualQty <= 0) return null;

  const idealCycle = totalPlannedDurationSec / totalPlannedQty;
  const actualCycle = totalActualDurationSec / totalActualQty;

  if (actualCycle === 0) {
    // Defensive: avoid divide by 0
    return null;
  }

  let P_day = idealCycle / actualCycle;

  // Cap at 1.0
  if (P_day > 1) {
    P_day = 1;
  }

  return P_day;
}

/**
 * computeQualityQ
 *
 * Compute Q_day:
 *
 *   goodQty = totalActualQty - totalDefectQty
 *   Q_day   = goodQty / totalActualQty
 *
 * If totalActualQty === 0, return null.
 */
function computeQualityQ(agg) {
  const {
    totalActualQty,
    totalDefectQty
  } = agg;

  if (totalActualQty <= 0) return null;

  const goodQty = totalActualQty - totalDefectQty;
  const Q_day = goodQty / totalActualQty;

  return Q_day;
}

/**
 * attachDailyPQOEE
 *
 * Mutates dailyStats in place by adding:
 *   P, Q, OEE
 *
 * dailyStats comes from buildAvailabilityDaily() and already
 * has A_part and A_value.
 *
 * productionByEquipmentDay comes from buildProductionWindows().
 *
 * After this function:
 *   dailyStats[equipId][dayKey].P
 *   dailyStats[equipId][dayKey].Q
 *   dailyStats[equipId][dayKey].OEE
 * are all populated (or null).
 */
function attachDailyPQOEE(dailyStats, productionByEquipmentDay) {
  for (const equipId of Object.keys(productionByEquipmentDay)) {
    const perDayWindows = productionByEquipmentDay[equipId];

    // Ensure dailyStats[equipId] exists even if Availability didn't produce it yet
    if (!dailyStats[equipId]) {
      dailyStats[equipId] = {};
    }

    for (const dayKey of Object.keys(perDayWindows)) {
      const windowsThisDay = perDayWindows[dayKey];
      const agg = aggregateDayProduction(windowsThisDay);

      // Performance P
      const P_day = computePerformanceP(agg);

      // Quality Q
      const Q_day = computeQualityQ(agg);

      // Make sure the container for this [equipId][dayKey] exists
      if (!dailyStats[equipId][dayKey]) {
        dailyStats[equipId][dayKey] = {};
      }

      // Attach P and Q
      dailyStats[equipId][dayKey].P = P_day;
      dailyStats[equipId][dayKey].Q = Q_day;

      // Compute OEE only if A, P, Q are all valid
      const A_day = dailyStats[equipId][dayKey].A_value;
      if (
        A_day !== null &&
        P_day !== null &&
        Q_day !== null
      ) {
        dailyStats[equipId][dayKey].OEE = A_day * P_day * Q_day;
      } else {
        dailyStats[equipId][dayKey].OEE = null;
      }
    }
  }

  return dailyStats;
}

/**
 * printDailySummaryTable
 *
 * Pretty-print a summary table for visual inspection:
 * Equipment | Date       | A      | P      | Q      | OEE
 *
 * Notes:
 *   - Values printed with 4 decimal places if not null.
 *   - This is not yet the categorized output. Categorization
 *     ("Bad", "Good", "Excellent", ...) akan ditangani tahap berikutnya.
 */
function printDailySummaryTable(dailyStats) {
  console.log('=== DAILY METRICS SUMMARY (A, P, Q, OEE) ===');
  console.log('Equipment | Date       | A      | P      | Q      | OEE');
  console.log('--------------------------------------------------------');

  const equipIds = Object.keys(dailyStats).sort((a, b) => Number(a) - Number(b));

  for (const equipId of equipIds) {
    const days = Object.keys(dailyStats[equipId]).sort();
    for (const dayKey of days) {
      const rec = dailyStats[equipId][dayKey];

      const A_val = rec.A_value;
      const P_val = rec.P;
      const Q_val = rec.Q;
      const OEE_val = rec.OEE;

      const fmt = (val) =>
        val === null ? 'N/A'.padEnd(6) : Number(val).toFixed(4).padEnd(6);

      console.log(
        String(equipId).padEnd(9),
        '|',
        dayKey.padEnd(10),
        '|',
        fmt(A_val),
        '|',
        fmt(P_val),
        '|',
        fmt(Q_val),
        '|',
        fmt(OEE_val)
      );
    }
  }
}

/**
 * main
 *
 * Orchestrates:
 *   1. Build productionByEquipmentDay (milestone 5).
 *   2. Build dailyStats with Availability A (milestone 6).
 *   3. Attach P, Q, and OEE into dailyStats (this file).
 *   4. Print summary table.
 *
 * Returns the enriched dailyStats object.
 */
function main() {
  // Step 1: production windows per equipment per day
  const productionByEquipmentDay = buildProductionWindows();

  // Step 2: availability per equipment per day (A already computed)
  const dailyStatsWithA = buildAvailabilityDaily();

  // Step 3: add Performance (P), Quality (Q), and OEE to the same structure
  const enrichedDailyStats = attachDailyPQOEE(
    dailyStatsWithA,
    productionByEquipmentDay
  );

  // Step 4: print a readable daily table
  // printDailySummaryTable(enrichedDailyStats);

  return enrichedDailyStats;
}

// Allow direct CLI usage
if (require.main === module) {
  main();
}

module.exports = {
  main,
  aggregateDayProduction,
  computePerformanceP,
  computeQualityQ,
  attachDailyPQOEE,
  printDailySummaryTable
};
