/**
 * Purpose:
 *   Build a structured view of production windows per equipment per calendar day.
 *
 * Description:
 *   The production dataset (production.json) describes planned and actual production
 *   for each equipment, including time window, planned duration, planned quantity,
 *   actual quantity, and defect quantity.
 *
 *   This module:
 *     1. Loads the raw production records.
 *     2. Normalizes each record into an internal schema with Date objects.
 *     3. Groups all normalized windows by equipment_id and by day ("YYYY-MM-DD").
 *
 *   The resulting structure productionByEquipmentDay[equipmentId][dayKey] = [ ...windows ]
 *   will be consumed later by the OEE calculation logic. OEE requires:
 *     - Availability (A)
 *     - Performance (P)
 *     - Quality (Q)
 *     - OEE = A * P * Q
 *
 *   This module does NOT calculate A, P, Q, or OEE. It only prepares data.
 *
 * Business rules enforced here:
 *   - Each record is attached to the day corresponding to its start timestamp.
 *   - Records where finish < start are considered invalid and skipped with a warning.
 *   - Days with no production windows for an equipment will simply not appear
 *     in that equipment's map. These days will later be treated as "No Production"
 *     and excluded from OEE computation.
 *
 * Input reference (from production.json):
 *   {
 *     "equipment_id": 1,
 *     "planned_duration_in_second": 14400,
 *     "planned_quantity": 20,
 *     "start_production": "2024/12/1 00:00:01",
 *     "finish_production": "2024/12/1 04:02:25",
 *     "actual_quantity": 18,
 *     "defect_quantity": 2
 *   }
 *
 * Internal normalized schema pushed into productionByEquipmentDay:
 *   {
 *     start: Date,
 *     end: Date,
 *     plannedDurationSec: number,
 *     plannedQty: number,
 *     actualQty: number,
 *     defectQty: number
 *   }
 *
 * The original equipment_id is preserved at the map key level.
 */

const fs = require('fs');
const path = require('path');

// Use shared time helpers for consistency across modules.
// timeUtils.js exports parseTimestamp(), formatDateKey(), etc.
const { parseTimestamp, formatDateKey } = require('../utils/timeUtils');

/**
 * normalizeProductionRecord
 *
 * Convert one raw record from production.json into an internal window object.
 * Returns null if the record is logically invalid (for example, end < start).
 */
function normalizeProductionRecord(raw) {
  const {
    equipment_id,
    start_production,
    finish_production,
    planned_duration_in_second,
    planned_quantity,
    actual_quantity,
    defect_quantity
  } = raw;

  // Parse timestamps into Date using shared util
  const start = parseTimestamp(start_production);
  const end = parseTimestamp(finish_production);

  // Basic integrity check
  if (end < start) {
    console.warn('[prepareProductionWindows] Skipping invalid record (end < start):', raw);
    return null;
  }

  return {
    equipment_id: Number(equipment_id),
    start,
    end,
    plannedDurationSec: Number(planned_duration_in_second),
    plannedQty: Number(planned_quantity),
    actualQty: Number(actual_quantity),
    defectQty: Number(defect_quantity)
  };
}

/**
 * groupByEquipmentAndDay
 *
 * Build the nested structure:
 *   result[equipmentId][dayKey] = [ { ...window }, ... ]
 *
 * equipmentId is stored as string (object key). dayKey is "YYYY-MM-DD".
 */
function groupByEquipmentAndDay(normalizedWindows) {
  const result = {};

  for (const win of normalizedWindows) {
    if (!win) continue; // skip invalid/null

    const equipmentIdKey = String(win.equipment_id);
    const dayKey = formatDateKey(win.start);

    if (!result[equipmentIdKey]) {
      result[equipmentIdKey] = {};
    }
    if (!result[equipmentIdKey][dayKey]) {
      result[equipmentIdKey][dayKey] = [];
    }

    result[equipmentIdKey][dayKey].push({
      start: win.start,
      end: win.end,
      plannedDurationSec: win.plannedDurationSec,
      plannedQty: win.plannedQty,
      actualQty: win.actualQty,
      defectQty: win.defectQty
    });
  }

  return result;
}

/**
 * loadProductionData
 *
 * Read and parse production.json from ../../data.
 * Throws if the file is not an array.
 */
function loadProductionData() {
  const filePath = path.join(__dirname, '..', '..', 'data', 'production.json');
  const fileText = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(fileText);

  if (!Array.isArray(parsed)) {
    throw new Error('production.json is expected to contain an array of records');
  }

  return parsed;
}

/**
 * main
 *
 * Orchestrates:
 *   1. Load production data
 *   2. Normalize records
 *   3. Group by equipment/day
 *   4. Print final structure for inspection
 */
function main() {
  const rawRecords = loadProductionData();

  // Step 1: normalize
  const normalizedWindows = rawRecords
    .map(normalizeProductionRecord)
    .filter(Boolean);

  // Step 2: group per equipment per date
  const productionByEquipmentDay = groupByEquipmentAndDay(normalizedWindows);

  // Step 3: output for verification
  // console.log('=== PRODUCTION WINDOWS GROUPED BY EQUIPMENT AND DAY ===');
  // console.dir(productionByEquipmentDay, { depth: null });

  return productionByEquipmentDay;
}

// Execute when run directly (manual run: node src/oee/prepareProductionWindows.js)
if (require.main === module) {
  main();
}

module.exports = {
  main,
  loadProductionData,
  normalizeProductionRecord,
  groupByEquipmentAndDay
};
