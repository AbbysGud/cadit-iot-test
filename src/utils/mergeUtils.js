/**
 * Utilities for loading and normalizing status data from the provided JSON files.
 *
 * This module is responsible for:
 * - Reading automatic machine status logs (status.json)
 * - Reading manual status logs from operators (manual_status.json)
 * - Converting both sources into a consistent internal format
 *
 * The consistent internal format for each interval is:
 * {
 *   equipment_id: number,
 *   start: Date,
 *   end: Date,
 *   source: "auto" | "manual",
 *   status: string,         // e.g. "RUNNING", "IDLE", "DOWN", "OFFLINE"
 *   reason: string | null,  // e.g. "Status Down", "Manpower Shortage Alert", etc.
 * }
 *
 */

const fs = require('fs');
const path = require('path');

const {
  parseTimestamp,
  formatDateKey,
} = require('./timeUtils');


/**
 * Safely load and parse a JSON file from the /data folder.
 *
 * @param {string} filename - e.g. "status.json"
 * @returns {Array<Object>} parsed array of raw records from the JSON file
 */
function loadJsonFile(filename) {
  const filePath = path.join(__dirname, '..', '..', 'data', filename);

  // Read as UTF-8 text
  const fileContent = fs.readFileSync(filePath, 'utf-8');

  // Parse JSON
  const data = JSON.parse(fileContent);

  if (!Array.isArray(data)) {
    throw new Error(`Expected an array in ${filename}, got something else`);
  }

  return data;
}


/**
 * Normalize automatic machine status data (status.json).
 *
 * The expected raw structure for each record in status.json is assumed to be:
 * {
 *   "equipment_id": 1,
 *   "start_time": "2024/12/1 00:00:01",
 *   "end_time": "2024/12/1 03:45:30",
 *   "status": "RUNNING"
 * }
 *
 * Convert it to internal standard format:
 * {
 *   equipment_id: 1,
 *   start: Date,
 *   end: Date,
 *   source: "auto",
 *   status: "RUNNING",
 *   reason: "Status Down" | null
 * }
 *
 * Rules:
 * - If status === "DOWN", we assign reason = "Status Down"
 *   (the PDF says to use "Status Down" as the reason if the downtime comes from automatic status data).
 * - Otherwise reason = null
 *
 * @param {Array<Object>} rawStatusArray
 * @returns {Array<Object>}
 */
function normalizeAutoStatus(rawStatusArray) {
  const result = [];

  for (const item of rawStatusArray) {
    const {
      equipment_id,
      start_time,
      end_time,
      status,
    } = item;

    // Parse timestamps once here so downstream code always uses Date
    const startDate = parseTimestamp(start_time);
    const endDate = parseTimestamp(end_time);

    if (endDate < startDate) {
      console.warn(
        '[normalizeAutoStatus] Skipping invalid interval where end < start:',
        item
      );
      continue;
    }

    // Prepare reason
    let reason = null;
    if (status === 'DOWN') {
      reason = 'Status Down';
    }

    result.push({
      equipment_id,
      start: startDate,
      end: endDate,
      source: 'auto',
      status,
      reason,
    });
  }

  return result;
}


/**
 * Normalize manual status data (manual_status.json).
 *
 * The expected raw structure for each record in manual_status.json is assumed to be:
 * {
 *   "equipment_id": 1,
 *   "start_time": "2024/12/1 10:00:00",
 *   "end_time": "2024/12/1 10:30:00",
 *   "reason": "Manpower Shortage Alert"
 * }
 *
 * Unlike automatic status, manual data does not explicitly say "status: DOWN".
 * But by definition of the task, manual status entries represent downtime reasons.
 *
 * Normalize manual entries as:
 * {
 *   equipment_id: 1,
 *   start: Date,
 *   end: Date,
 *   source: "manual",
 *   status: "DOWN",                    // manual entries mean some form of downtime
 *   reason: "Manpower Shortage Alert", // taken directly from the file
 * }
 *
 * @param {Array<Object>} rawManualArray
 * @returns {Array<Object>}
 */
function normalizeManualStatus(rawManualArray) {
  const result = [];

  for (const item of rawManualArray) {
    const {
      equipment_id,
      start_time,
      end_time,
      reason,
    } = item;

    const startDate = parseTimestamp(start_time);
    const endDate = parseTimestamp(end_time);

    if (endDate < startDate) {
      console.warn(
        '[normalizeManualStatus] Skipping invalid interval where end < start:',
        item
      );
      continue;
    }

    result.push({
      equipment_id,
      start: startDate,
      end: endDate,
      source: 'manual',
      status: 'DOWN',     // manual entries always treated as downtime
      reason: reason || null,
    });
  }

  return result;
}


/**
 * Public loader for automatic status data.
 *
 * 1. Read data/status.json
 * 2. Normalize structure using normalizeAutoStatus
 *
 * @returns {Array<Object>} array of normalized automatic status intervals
 */
function loadStatusData() {
  const raw = loadJsonFile('status.json');
  return normalizeAutoStatus(raw);
}


/**
 * Public loader for manual status data.
 *
 * 1. Read data/manual_status.json
 * 2. Normalize structure using normalizeManualStatus
 *
 * @returns {Array<Object>} array of normalized manual status intervals
 */
function loadManualStatusData() {
  const raw = loadJsonFile('manual_status.json');
  return normalizeManualStatus(raw);
}


/**
 * Check if two intervals [a.start, a.end] and [b.start, b.end] overlap in time.
 *
 * Overlapping is considered if:
 *   a.start < b.end  AND  b.start < a.end
 *
 * @param {Object} a - { start: Date, end: Date }
 * @param {Object} b - { start: Date, end: Date }
 * @returns {boolean}
 */
function intervalsOverlap(a, b) {
  return a.start < b.end && b.start < a.end;
}


/**
 * Given one auto interval and one manual interval that DO overlap,
 * return an array of "remaining auto pieces" that are NOT covered
 * by the manual interval.
 *
 * Example:
 * auto   = [10:00 -------- 12:00)
 * manual =        [10:30 -- 11:00)
 *
 * result = [
 *   [10:00 -- 10:30),   // before manual
 *   [11:00 --------12:00) // after manual
 * ]
 *
 * If manual fully covers auto, result could be [].
 * If manual only trims the front or back, result could be just one piece.
 *
 * @param {Object} autoInt   - { start: Date, end: Date, ... }
 * @param {Object} manualInt - { start: Date, end: Date, ... }
 * @returns {Array<Object>} remaining auto pieces
 */
function splitAutoIntervalByManual(autoInt, manualInt) {
  const pieces = [];

  // Part before the manual overlap:
  // [auto.start, manual.start)
  if (autoInt.start < manualInt.start) {
    pieces.push({
      ...autoInt,
      start: autoInt.start,
      end: manualInt.start,
    });
  }

  // Part after the manual overlap:
  // [manual.end, auto.end)
  if (manualInt.end < autoInt.end) {
    pieces.push({
      ...autoInt,
      start: manualInt.end,
      end: autoInt.end,
    });
  }

  return pieces;
}


/**
 * Apply ONE manual interval override to a list of auto intervals.
 *
 * Steps:
 * - For each auto interval:
 *    - If it does NOT overlap with the manual, keep it as-is.
 *    - If it DOES overlap, replace it with only the non-overlapping parts
 *      (which is obtained from splitAutoIntervalByManual).
 *
 * The manual interval itself is NOT inserted here;
 * this function only modifies the auto list.
 *
 * @param {Array<Object>} autoList
 * @param {Object} manualInt
 * @returns {Array<Object>} newAutoList
 */
function applyManualOverride(autoList, manualInt) {
  const newAutoList = [];

  for (const autoInt of autoList) {
    if (!intervalsOverlap(autoInt, manualInt)) {
      // no overlap -> keep the original auto interval
      newAutoList.push(autoInt);
    } else {
      // overlap -> keep only the leftover pieces that are not covered by manual
      const pieces = splitAutoIntervalByManual(autoInt, manualInt);

      // filter out any zero-length or negative intervals
      for (const p of pieces) {
        if (p.end > p.start) {
          newAutoList.push(p);
        }
      }
    }
  }

  return newAutoList;
}


/**
 * Merge automatic and manual status intervals for all equipment,
 * with manual having higher priority.
 *
 * High-level steps:
 * 1. Group intervals by equipment_id (so each equipment is handled independently).
 * 2. For each equipment:
 *    a. Start from that equipment's auto intervals.
 *    b. For each manual interval:
 *         - applyManualOverride() to cut auto pieces where needed
 *    c. The final timeline = (remaining auto pieces) + (all manual intervals)
 *    d. Sort final timeline by start time
 *
 * Result:
 * Return ONE combined array for ALL equipment,
 * but each item is guaranteed to have no overlap between auto/manual
 * for that same equipment and time range.
 *
 * @param {Array<Object>} autoIntervals    - normalized auto intervals
 * @param {Array<Object>} manualIntervals  - normalized manual intervals
 * @returns {Array<Object>} mergedIntervals
 */
function mergeStatus(autoIntervals, manualIntervals) {
  // Group by equipment_id
  const byEquipAuto = {};
  for (const a of autoIntervals) {
    if (!byEquipAuto[a.equipment_id]) {
      byEquipAuto[a.equipment_id] = [];
    }
    byEquipAuto[a.equipment_id].push(a);
  }

  const byEquipManual = {};
  for (const m of manualIntervals) {
    if (!byEquipManual[m.equipment_id]) {
      byEquipManual[m.equipment_id] = [];
    }
    byEquipManual[m.equipment_id].push(m);
  }

  // Make sure each equipment's intervals are sorted by start time for determinism
  for (const eid of Object.keys(byEquipAuto)) {
    byEquipAuto[eid].sort((a, b) => a.start - b.start);
  }
  for (const eid of Object.keys(byEquipManual)) {
    byEquipManual[eid].sort((a, b) => a.start - b.start);
  }

  const mergedAllEquip = [];

  // For each equipment_id that appears in either dataset:
  const allEquipmentIds = new Set([
    ...Object.keys(byEquipAuto),
    ...Object.keys(byEquipManual),
  ]);

  for (const eid of allEquipmentIds) {
    const autos = byEquipAuto[eid] || [];
    const manuals = byEquipManual[eid] || [];

    //     Start with auto as "current version of timeline"
    let currentAuto = autos;

    //     For each manual interval of this equipment,
    //     cut the auto timeline so manual takes priority.
    for (const manualInt of manuals) {
      currentAuto = applyManualOverride(currentAuto, manualInt);
    }

    //     The final intervals for this equipment =
    //     leftover auto intervals (after cut) + ALL manual intervals
    const finalForEquip = [
      ...currentAuto,
      ...manuals,
    ];

    // Sort finalForEquip by start time
    finalForEquip.sort((a, b) => a.start - b.start);

    // Attach to global merged list
    mergedAllEquip.push(...finalForEquip);
  }

  // Sort everything (all equipments) by equipment_id then by start time
  mergedAllEquip.sort((a, b) => {
    if (a.equipment_id !== b.equipment_id) {
      return a.equipment_id - b.equipment_id;
    }
    return a.start - b.start;
  });

  return mergedAllEquip;
}


module.exports = {
  loadStatusData,
  loadManualStatusData,
  normalizeAutoStatus,
  normalizeManualStatus,
  loadJsonFile,
  mergeStatus,
  intervalsOverlap,
  splitAutoIntervalByManual,
  applyManualOverride,
};
