/**
 * Purpose:
 *   Final daily OEE report generator for Question 3.
 *
 * Description:
 *   Produces the per-equipment, per-day OEE table required by the spec.
 *   For each equipment_id and each production day:
 *     - Availability (A) is taken from status.json only (DOWN, RUNNING, IDLE).
 *     - Performance (P) is computed from planned vs actual cycle time.
 *     - Quality (Q) is computed from good units vs total actual units.
 *     - OEE = A * P * Q.
 *
 *   Each OEE value is then mapped to a category band:
 *     Bad / Minimum / Good / Recommended / Excellent.
 *
 *   Output table (final daily view):
 *   Equipment | Date       | A      | P      | Q      | OEE    | Category
 *   ----------------------------------------------------------------------
 *   1         | 2024-12-01 | 0.86   | 0.95   | 0.98   | 0.80   | Recommended
 *
 * Data sources:
 *   - production.json      → production windows (start/end, qty, etc.)
 *   - status.json          → equipment status timeline (RUNNING / IDLE / DOWN / OFFLINE)
 *
 * Internal modules involved (Milestones 5–7, unchanged):
 *   - prepareProductionWindows.js (Milestone 5)
 *   - availabilityFromStatus.js   (Milestone 6)
 *   - dailyMetrics.js             (Milestone 7)
 *
 * Final averaging rules (per PDF):
 *   - Average A, P, Q by arithmetic mean (exclude “No Production” days/equipment).
 *   - For multi-day (per equipment):   A_eq, P_eq, Q_eq → OEE_eq = A_eq × P_eq × Q_eq
 *   - For multi-equipment (per day):   A_day, P_day, Q_day → OEE_day = A_day × P_day × Q_day
 *   - For multi-equip & multi-day:     average by day within equipment, then across equipment; OEE = A × P × Q
 *
 * CLI:
 *   # Standard daily OEE summary (final mode)
 *   node src/oeeCalculation.js
 *
 *   # Average across multiple days (all equipment)
 *   node src/oeeCalculation.js --avg-days=2024-12-01:2024-12-07
 *
 *   # Average across selected equipment and days
 *   node src/oeeCalculation.js --avg-days=2024-12-01:2024-12-07 --equipments=1,3
 *
 *   # Plant average per day (multi-equipment per day)
 *   node src/oeeCalculation.js --plant-daily --avg-days=2024-12-01:2024-12-07
 *
 *   # One overall average (multi-day + multi-equipment)
 *   node src/oeeCalculation.js --overall --avg-days=2024-12-01:2024-12-07 --equipments=1,2,3,4
 * 
 *   # Filter daily summary output only (does not affect averaging)
 *   node src/oeeCalculation.js --date-range=2024-12-01:2024-12-07 --equipments=1,3
 *
 *   # Apply both daily summary filter and averaging filters simultaneously
 *   node src/oeeCalculation.js --date-range=2024-12-01:2024-12-07 --avg-days=2024-12-01:2024-12-07 --equipments=1,3
 *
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

/* ===========================================================================
 * Utilities (categories, formatting, argument parsing, date helpers)
 * =========================================================================== */

/**
 * Map an OEE numeric value (0..1) into the required textual category.
 *
 * Ranges (inclusive upper bounds) per problem statement:
 *   Bad:         0 ≤ OEE ≤ 0.50
 *   Minimum:     0.50 < OEE ≤ 0.60
 *   Good:        0.60 < OEE ≤ 0.75
 *   Recommended: 0.75 < OEE ≤ 0.85
 *   Excellent:   0.85 < OEE ≤ 1.00
 */
function classifyOEE(oee) {
  if (oee == null || Number.isNaN(oee)) return 'N/A';
  if (oee <= 0.50) return 'Bad';
  if (oee <= 0.60) return 'Minimum';
  if (oee <= 0.75) return 'Good';
  if (oee <= 0.85) return 'Recommended';
  return 'Excellent';
}

/**
 * Print numeric metrics with fixed precision; null/NaN becomes "-".
 * Uses 2 decimals system-wide for consistency.
 */
function formatNumber(value) {
  if (value == null || Number.isNaN(value)) return '-';
  return Number(value).toFixed(2);
}

/**
 * Robust accessor for daily A value. Supports either `A` or `A_value` keys,
 * since earlier milestones may emit one or the other.
 */
function getA(rec) {
  if (!rec) return null;
  return Number.isFinite(rec.A) ? rec.A : rec.A_value;
}

/**
 * Parse CLI flags:
 *   --avg-days=YYYY-MM-DD:YYYY-MM-DD
 *   --equipments=1,2,3
 *   --plant-daily
 *   --overall
 */
function parseArgs(argv) {
  const args = {};
  for (const raw of argv.slice(2)) {
    const [k, v] = raw.split('=');
    if (!k) continue;

    // boolean flags
    if (v === undefined) {
      if (k === '--plant-daily') args.plantDaily = true;
      if (k === '--overall') args.overall = true;
      continue;
    }

    if (k === '--avg-days') {
      const [from, to] = v.split(':');
      args.avgDays = { from, to };
    } else if (k === '--date-range') {
      const [from, to] = v.split(':');
      args.dateRange = { from, to };
    } else if (k === '--equipments') {
      args.equipments = v
        .split(',')
        .map(s => Number(s.trim()))
        .filter(Number.isFinite);
    }
  }
  return args;
}

/**
 * Generate an array of day keys between from..to inclusive (YYYY-MM-DD).
 * Assumes UTC midnights for simplicity.
 */
function listDaysBetween(from, to) {
  const out = [];
  const start = new Date(from + 'T00:00:00Z');
  const end = new Date(to + 'T00:00:00Z');
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/* ===========================================================================
 * Printers (final daily table + optional averaging summaries)
 * =========================================================================== */

/**
 * Render the final daily OEE table (Milestone 8 required output).
 *
 * Expected shape:
 *   dailyStats[equipmentId][dayKey] = {
 *     // Availability can be 'A' or 'A_value' depending on M6/M7 output
 *     A or A_value: number (0..1),
 *     P: number|null,
 *     Q: number|null,
 *     OEE: number|null
 *   }
 *   equipmentFilter number[]|null - if provided, only include these equipment IDs
 *   dayFilter string[]|null - if provided, only include these day keys
 *
 * Only prints days present in the map (days without production are not included).
 */
function printDailyOeeTable(dailyStats, equipmentFilter, dayFilter) {
  console.log('=== DAILY OEE SUMMARY (A, P, Q, OEE, Category) ===');
  console.log('Equipment | Date       | A      | P      | Q      | OEE    | Category');
  console.log('------------------------------------------------------------------------');

  const allIds = Object.keys(dailyStats).map(Number).sort((a, b) => a - b);
  const equipmentIds = (equipmentFilter && equipmentFilter.length) ? equipmentFilter : allIds;

  const daySet = (dayFilter && dayFilter.length) ? new Set(dayFilter) : null;

  for (const eqId of equipmentIds) {
    const perDayMap = dailyStats[eqId];
    if (!perDayMap) continue;

    let dayKeys = Object.keys(perDayMap).sort();
    if (daySet) dayKeys = dayKeys.filter(d => daySet.has(d));

    for (const dayKey of dayKeys) {
      const rec = perDayMap[dayKey];
      if (!rec) continue;

      const A = getA(rec);
      const P = rec.P;
      const Q = rec.Q;
      const OEE = rec.OEE;
      const oeeForCat = Number.isFinite(OEE) ? Number(OEE.toFixed(2)) : NaN;
      const category = classifyOEE(oeeForCat);

      const line = [
        String(eqId).padEnd(9, ' '),
        dayKey.padEnd(11, ' '),
        formatNumber(A).padEnd(4, ' '),
        formatNumber(P).padEnd(4, ' '),
        formatNumber(Q).padEnd(4, ' '),
        formatNumber(OEE).padEnd(5, ' '),
        category
      ].join(' | ');

      console.log(line);
    }
  }
  console.log();
}

/* ========================= Averaging per the PDF ========================= */

/**
 * Arithmetic mean of finite values; returns null if empty.
 */
function mean(values) {
  const arr = values.filter(Number.isFinite);
  if (!arr.length) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/**
 * Average across multiple days for ONE equipment.
 * Skips days not present (i.e., “No Production”).
 *
 * @returns { {equipmentId:number, days:number, A:number, P:number, Q:number, OEE:number, category:string} | null }
 */
function averageByDays(dailyStats, equipmentId, selectedDays /* string[] | null */) {
  const bucket = dailyStats[equipmentId] || {};
  const keys = (selectedDays && selectedDays.length)
    ? selectedDays.filter(d => bucket[d])
    : Object.keys(bucket);

  if (!keys.length) return null;

  const A = mean(keys.map(k => getA(bucket[k])));
  const P = mean(keys.map(k => bucket[k]?.P));
  const Q = mean(keys.map(k => bucket[k]?.Q));
  if (A == null || P == null || Q == null) return null;

  const OEE = A * P * Q;
  return { equipmentId, days: keys.length, A, P, Q, OEE, category: classifyOEE(OEE) };
}

/**
 * Average across multiple EQUIPMENTS for ONE day (plant daily average).
 * Skips equipment without production on that day.
 *
 * @returns { {dayKey:string, equipments:number, A:number, P:number, Q:number, OEE:number, category:string} | null }
 */
function averageByEquipmentsForDay(dailyStats, dayKey, equipmentIds /* number[] | null */) {
  const eqIds = (equipmentIds && equipmentIds.length)
    ? equipmentIds
    : Object.keys(dailyStats).map(Number);

  const rows = [];
  for (const id of eqIds) {
    const rec = dailyStats[id]?.[dayKey];
    if (rec) rows.push(rec);
  }
  if (!rows.length) return null;

  const A = mean(rows.map(r => getA(r)));
  const P = mean(rows.map(r => r.P));
  const Q = mean(rows.map(r => r.Q));
  if (A == null || P == null || Q == null) return null;

  const OEE = A * P * Q;
  return { dayKey, equipments: rows.length, A, P, Q, OEE, category: classifyOEE(OEE) };
}

/**
 * Average across multiple EQUIPMENTS and multiple DAYS.
 * Step 1: average per equipment across selected days
 * Step 2: average across those equipment results
 * Step 3: OEE = A × P × Q
 *
 * @returns { {equipments:number, days:number|string, A:number, P:number, Q:number, OEE:number, category:string} | null }
 */
function averageByEquipmentsAndDays(dailyStats, equipmentIds /* number[] | null */, selectedDays /* string[] | null */) {
  const ids = (equipmentIds && equipmentIds.length)
    ? equipmentIds
    : Object.keys(dailyStats).map(Number);

  const perEq = [];
  for (const id of ids) {
    const row = averageByDays(dailyStats, id, selectedDays);
    if (row) perEq.push(row);
  }
  if (!perEq.length) return null;

  const A = mean(perEq.map(r => r.A));
  const P = mean(perEq.map(r => r.P));
  const Q = mean(perEq.map(r => r.Q));
  if (A == null || P == null || Q == null) return null;

  const OEE = A * P * Q;
  return {
    equipments: perEq.length,
    days: selectedDays ? selectedDays.length : 'varied',
    A, P, Q, OEE, category: classifyOEE(OEE)
  };
}

/* ============================ Averaging Printers ============================ */

/**
 * Print multi-day average per equipment (rows = equipment, averaged over days).
 * If `selectedDays` is omitted, averages over all valid days per equipment.
 */
function printPerEquipmentMultiDay(dailyStats, equipmentIds, selectedDays) {
  const ids = (equipmentIds && equipmentIds.length)
    ? equipmentIds
    : Object.keys(dailyStats).map(Number).sort((a, b) => a - b);

  console.log('=== MULTI-DAY AVERAGE PER EQUIPMENT ===');
  console.log('Equip. | Days | A      | P      | Q      | OEE    | Category');
  console.log('-------------------------------------------------------------');

  for (const id of ids) {
    const row = averageByDays(dailyStats, id, selectedDays);
    if (!row) continue;

    const line = [
      String(id).padEnd(6, ' '),
      String(row.days).padEnd(5, ' '),
      formatNumber(row.A).padEnd(6, ' '),
      formatNumber(row.P).padEnd(6, ' '),
      formatNumber(row.Q).padEnd(6, ' '),
      formatNumber(row.OEE).padEnd(7, ' '),
      row.category
    ].join(' | ');
    console.log(line);
  }
  console.log();
}

/**
 * Print plant daily average (rows = day, averaged across equipment that produced that day).
 */
function printPlantDailyAverage(dailyStats, selectedDays, equipmentIds) {
  const allDays = new Set();
  for (const id of Object.keys(dailyStats)) {
    for (const day of Object.keys(dailyStats[id])) allDays.add(day);
  }
  const days = (selectedDays && selectedDays.length)
    ? selectedDays
    : Array.from(allDays).sort();

  console.log('=== PLANT DAILY AVERAGE (multi-equipment per day) ===');
  console.log('Date       | Equip. | A      | P      | Q      | OEE    | Category');
  console.log('-------------------------------------------------------------------');

  for (const day of days) {
    const row = averageByEquipmentsForDay(dailyStats, day, equipmentIds);
    if (!row) continue;

    const line = [
      day.padEnd(10, ' '),
      String(row.equipments).padEnd(6, ' '),
      formatNumber(row.A).padEnd(6, ' '),
      formatNumber(row.P).padEnd(6, ' '),
      formatNumber(row.Q).padEnd(6, ' '),
      formatNumber(row.OEE).padEnd(7, ' '),
      row.category
    ].join(' | ');
    console.log(line);
  }
  console.log();
}

/**
 * Print one overall average row (multi-equipment + multi-day).
 */
function printOverallAverage(dailyStats, equipmentIds, selectedDays) {
  const row = averageByEquipmentsAndDays(dailyStats, equipmentIds, selectedDays);
  if (!row) return;

  console.log('=== OVERALL AVERAGE (multi-equipment & multi-day) ===');
  console.log(`Equipments: ${row.equipments}  Days: ${row.days}`);
  console.log(
    `A=${formatNumber(row.A)}  P=${formatNumber(row.P)}  Q=${formatNumber(row.Q)}  ` +
    `OEE=${formatNumber(row.OEE)}  Category=${row.category}`
  );
  console.log();
}

/* ===========================================================================
 * Main Orchestration
 * =========================================================================== */

/**
 * High-level flow:
 *   1) Build production windows per equipment per day (Milestone 5).
 *   2) Build availability per equipment per day (Milestone 6).
 *   3) Compute daily A/P/Q/OEE per equipment per day (Milestone 7).
 *   4) Print final daily table (Milestone 8).
 *   5) Optionally print averaging summaries according to flags.
 *
 * @returns {Record<number, Record<string, {A|A_value:number,P:number,Q:number,OEE:number}>>}
 */
function main() {
  const productionByEquipmentDay = buildProductionWindows();
  const availabilityByEquipmentDay = buildAvailabilityDaily();

  // computeDailyMetrics should return:
  // dailyStats[equipmentId][dayKey] = { A or A_value, P, Q, OEE }
  const dailyStats = computeDailyMetrics(
    productionByEquipmentDay,
    availabilityByEquipmentDay
  );

  // Optional averaging sections
  const args = parseArgs(process.argv);

  let selectedDaysForAvg = null;
  if (args.avgDays?.from && args.avgDays?.to) {
    selectedDaysForAvg = listDaysBetween(args.avgDays.from, args.avgDays.to);
  }

  // Default daily range = avg-days unless overridden by explicit date-range
  let selectedDaysForDaily = null;
  if (args.dateRange?.from && args.dateRange?.to) {
    selectedDaysForDaily = listDaysBetween(args.dateRange.from, args.dateRange.to);
  } else if (selectedDaysForAvg) {
    selectedDaysForDaily = selectedDaysForAvg;
  }
  
  // Final daily OEE table
  printDailyOeeTable(dailyStats, args.equipments, selectedDaysForDaily);

  if (args.plantDaily) {
    printPlantDailyAverage(dailyStats, selectedDaysForAvg, args.equipments);
  }
  if (args.overall) {
    printOverallAverage(dailyStats, args.equipments, selectedDaysForAvg);
  }
  if (selectedDaysForAvg  && !args.plantDaily && !args.overall) {
    // Helpful default when a date range is provided: per-equipment multi-day averages.
    printPerEquipmentMultiDay(dailyStats, args.equipments, selectedDaysForAvg);
  }

  return dailyStats;
}

// Execute when run directly
if (require.main === module) {
  main();
}

module.exports = {
  main,
  classifyOEE,
  printDailyOeeTable,
  printOverallAverage,
  printPlantDailyAverage,
  printPerEquipmentMultiDay,
  averageByDays,
  averageByEquipmentsForDay,
  averageByEquipmentsAndDays
};
