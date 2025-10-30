/**
 * Purpose:
 *   Compute daily Availability (A) for each equipment and each production day.
 *
 * Core idea:
 *   A_day = (Run + Idle) / (Run + Idle + Down)
 *
 * Notes:
 *   - Only status.json is used (no manual_status.json).
 *   - Only time INSIDE production windows counts.
 *   - OFFLINE is tracked but excluded from denominator.
 *   - Calculated per equipment per dayKey (YYYY-MM-DD).
 *
 * Output structure:
 *   dailyStats[equipmentId][dayKey] = {
 *     A_part: { sumRun, sumIdle, sumDown },
 *     A_value: <number or null if cannot compute>
 *   }
 */

const fs = require('fs');
const path = require('path');

const {
  parseTimestamp,
  formatDateKey
} = require('../utils/timeUtils');

const {
  main: buildProductionWindows
} = require('./prepareProductionWindows');

/**
 * loadStatusData
 *
 * Read and parse status.json (automatic status only).
 * Returns array of normalized intervals:
 *   { equipment_id: number, start: Date, end: Date, status: string }
 */
function loadStatusData() {
  const statusPath = path.join(__dirname, '..', '..', 'data', 'status.json');
  const rawText = fs.readFileSync(statusPath, 'utf-8');
  const arr = JSON.parse(rawText);

  if (!Array.isArray(arr)) {
    throw new Error('status.json is expected to be an array');
  }

  const normalized = [];

  for (const rec of arr) {
    const {
      equipment_id,
      start_time,
      end_time,
      status
    } = rec;

    const start = parseTimestamp(start_time);
    const end = parseTimestamp(end_time);

    // filter obvious invalids
    if (end <= start) {
      console.warn('[availabilityFromStatus] Skipping invalid status record (end <= start):', rec);
      continue;
    }

    normalized.push({
      equipment_id: Number(equipment_id),
      start,
      end,
      status: String(status).toUpperCase().trim()
    });
  }

  return normalized;
}

/**
 * groupStatusByEquipment
 *
 * Speeds up lookup by grouping status intervals by equipment_id.
 *
 * result[equipmentId] = [ {start, end, status}, ...sortedByStart? ]
 */
function groupStatusByEquipment(statusList) {
  const byEq = {};

  for (const st of statusList) {
    const key = String(st.equipment_id);
    if (!byEq[key]) byEq[key] = [];
    byEq[key].push({
      start: st.start,
      end: st.end,
      status: st.status
    });
  }

  for (const eqId of Object.keys(byEq)) {
    byEq[eqId].sort((a, b) => a.start - b.start);
  }

  return byEq;
}

/**
 * getDayBounds
 *
 * For a given dayKey "YYYY-MM-DD", return [dayStart, dayEnd) as Date objects.
 * dayEnd is exclusive (midnight of next day).
 */
function getDayBounds(dayKey) {
  // dayKey is already "YYYY-MM-DD"
  const [y, m, d] = dayKey.split('-').map(Number);

  // JS Date uses monthIndex 0-11
  const dayStart = new Date(y, m - 1, d, 0, 0, 0);
  const dayEnd = new Date(y, m - 1, d + 1, 0, 0, 0);

  return { dayStart, dayEnd };
}

/**
 * intersectInterval
 *
 * Given two ranges [aStart, aEnd) and [bStart, bEnd),
 * return their overlap duration in seconds.
 * If no overlap, return 0.
 */
function getOverlapSeconds(aStart, aEnd, bStart, bEnd) {
  const start = aStart > bStart ? aStart : bStart;
  const end = aEnd < bEnd ? aEnd : bEnd;
  if (end <= start) return 0;
  const ms = end.getTime() - start.getTime();
  return ms / 1000;
}

/**
 * computeDailyAvailability
 *
 * productionByEquipmentDay:
 *   from prepareProductionWindows.main()
 *
 * statusByEquipment:
 *   from groupStatusByEquipment()
 *
 * Returns dailyStats:
 * {
 *   [equipmentId]: {
 *     [dayKey]: {
 *       A_part: { sumRun, sumIdle, sumDown },
 *       A_value: number|null
 *     }
 *   }
 * }
 */
function computeDailyAvailability(productionByEquipmentDay, statusByEquipment) {
  const dailyStats = {};

  // Loop each equipment that actually has production
  for (const equipId of Object.keys(productionByEquipmentDay)) {
    const perDayWindows = productionByEquipmentDay[equipId];
    const statusList = statusByEquipment[equipId] || [];

    if (!dailyStats[equipId]) {
      dailyStats[equipId] = {};
    }

    // Loop each day that has production windows
    for (const dayKey of Object.keys(perDayWindows)) {
      const { dayStart, dayEnd } = getDayBounds(dayKey);

      // Initialize accumulators for this (equipment, day)
      let sumRun = 0;
      let sumIdle = 0;
      let sumDown = 0;
      let sumOffline = 0; // tracked but not in denominator

      const windowsThisDay = perDayWindows[dayKey];

      // For each production window in this day
      for (const win of windowsThisDay) {
        const windowStart = win.start;
        const windowEnd = win.end;

        // Limit this production window to the current day bounds.
        // This handles cross-midnight cases gracefully.
        const prodStart = windowStart > dayStart ? windowStart : dayStart;
        const prodEnd = windowEnd < dayEnd ? windowEnd : dayEnd;
        if (prodEnd <= prodStart) {
          // window doesn't actually contribute to this calendar day
          continue;
        }

        // Now find intersecting machine status intervals.
        for (const st of statusList) {
          // Quick reject: if status interval doesn't intersect production window at all, skip
          if (st.end <= prodStart) continue;
          if (st.start >= prodEnd) continue;

          // There's some overlap. Measure overlap in seconds,
          // but clamp also to prodStart/prodEnd
          const overlapSec = getOverlapSeconds(
            st.start,
            st.end,
            prodStart,
            prodEnd
          );
          if (overlapSec <= 0) continue;

          // Accumulate by status
          switch (st.status) {
            case 'RUNNING':
              sumRun += overlapSec;
              break;
            case 'IDLE':
              sumIdle += overlapSec;
              break;
            case 'DOWN':
              sumDown += overlapSec;
              break;
            case 'OFFLINE':
              sumOffline += overlapSec;
              break;
            default:
              // Unknown status types are ignored
              break;
          }
        }
      }

      // Calculate Availability A for this day
      const denom = sumRun + sumIdle + sumDown;
      let A_value = null;
      if (denom > 0) {
        A_value = (sumRun + sumIdle) / denom;
      }

      dailyStats[equipId][dayKey] = {
        A_part: {
          sumRun,
          sumIdle,
          sumDown
        },
        A_value
      };
    }
  }

  return dailyStats;
}

/**
 * main
 *
 * 1. Build production windows per equipment per day (milestone 5 result)
 * 2. Load status.json (automatic only)
 * 3. Compute Availability per equipment per day
 * 4. Print the result for inspection
 */
function main() {
  const productionByEquipmentDay = buildProductionWindows();
  const statusList = loadStatusData();
  const statusByEquipment = groupStatusByEquipment(statusList);

  const dailyStats = computeDailyAvailability(
    productionByEquipmentDay,
    statusByEquipment
  );

  // console.log('=== DAILY AVAILABILITY (A) PER EQUIPMENT PER DAY ===');
  // for (const equipId of Object.keys(dailyStats)) {
  //   for (const dayKey of Object.keys(dailyStats[equipId])) {
  //     const { A_part, A_value } = dailyStats[equipId][dayKey];
  //     const { sumRun, sumIdle, sumDown } = A_part;

  //     // A_value bisa null jika denom = 0
  //     console.log(
  //       `Equipment ${equipId} @ ${dayKey} -> A = ${
  //         A_value === null ? 'N/A' : A_value.toFixed(4)
  //       } (run=${sumRun.toFixed(1)}s idle=${sumIdle.toFixed(1)}s down=${sumDown.toFixed(1)}s)`
  //     );
  //   }
  // }

  return dailyStats;
}

// Allow running directly
if (require.main === module) {
  main();
}

module.exports = {
  main,
  loadStatusData,
  groupStatusByEquipment,
  computeDailyAvailability,
  getOverlapSeconds,
  getDayBounds
};
