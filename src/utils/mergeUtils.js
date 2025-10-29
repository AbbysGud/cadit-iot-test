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


module.exports = {
  loadStatusData,
  loadManualStatusData,
  normalizeAutoStatus,
  normalizeManualStatus,
  loadJsonFile,
};
