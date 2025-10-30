/**
 * Purpose:
 *   Generate a summarized daily downtime report based on the merged machine
 *   status timeline produced by mergeStatus().
 *
 * Responsibilities:
 *   - Load both automatic and manual status logs
 *   - Merge them into a unified, conflict-free timeline
 *   - Extract only "DOWN" intervals
 *   - Split intervals that cross midnight
 *   - Aggregate total duration and occurrences per (equipment_id, date, reason)
 *   - Print the summary table to the console (as required by the assessment)
 *
 * Output Columns:
 *   Equipment | Date | Reason | Total (minutes) | Occurrences
 */

const fs = require('fs');
const path = require('path');

const {
  splitIntervalByMidnight,
  getDurationMinutes,
  formatDateKey,
} = require('./utils/timeUtils');

const {
  normalizeAutoStatus,
  normalizeManualStatus,
  mergeStatus,
} = require('./utils/mergeUtils');

/**
 * @param {Object} opts
 * @param {number[]|null} opts.equipments   List of equipment IDs to include. Null = all.
 * @param {{from:string,to:string}|null} opts.dateRange  Inclusive YYYY-MM-DD range. Null = all.
 * @param {'day'|'reason'|'day-reason'} opts.groupBy     Aggregation grain. Default: 'day'
 */
function computeDowntimeAggregation(opts = {}) {
  const equipments = Array.isArray(opts.equipments) && opts.equipments.length ? opts.equipments : null;
  const dateRange  = (opts.dateRange && opts.dateRange.from && opts.dateRange.to)
    ? { from: opts.dateRange.from, to: opts.dateRange.to }
    : null;
  const groupBy    = opts.groupBy || 'day-reason'; // 'day', 'reason', or 'day-reason'

  /**
   * Step 1: Load raw JSON data from /data folder.
   * Automatic: status.json
   * Manual   : manual_status.json
   */
  const autoRaw = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'data', 'status.json'), 'utf-8')
  );
  const manualRaw = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'data', 'manual_status.json'), 'utf-8')
  );

  /**
   * Step 2: Normalize both datasets into the standard internal format.
   * Then merge them into a single, non-overlapping timeline.
   */
  const autoIntervals = normalizeAutoStatus(autoRaw);
  const manualIntervals = normalizeManualStatus(manualRaw);
  const mergedTimeline = mergeStatus(autoIntervals, manualIntervals);

  // Helper for range test (inclusive)
  const inDateRange = (isoDateStr) => {
    if (!dateRange) return true;
    return isoDateStr >= dateRange.from && isoDateStr <= dateRange.to;
  };

  /**
   * Step 3: Initialize an accumulator for daily aggregation.
   *
   * Structure:
   * {
   *   "1|2024-12-03|Manpower Shortage Alert": { totalMinutes: 120.0, occurrences: 1 },
   *   ...
   * }
   */
  const accumulator = {};

  /**
   * Step 4: Iterate through merged intervals and aggregate downtime durations.
   */
  for (const interval of mergedTimeline) {
    const { equipment_id, start, end, status, source, reason } = interval;

    // Filter by equipment
    if (equipments && !equipments.includes(Number(equipment_id))) continue;

    // Skip non-downtime intervals
    if (status !== 'DOWN') continue;

    // Split intervals that cross midnight into separate day segments
    const segments = splitIntervalByMidnight(start, end);

    for (const seg of segments) {
      const dateKey = formatDateKey(seg.start); // YYYY-MM-DD

      // Filter by date range after splitting
      if (!inDateRange(dateKey)) continue;

      const minutes = getDurationMinutes(seg.start, seg.end);

      // Choose reason according to data source
      const finalReason =
        source === 'manual' ? reason || 'Manual Reason Missing' : 'Status Down';

      // Construct unique key for aggregation
      let key;
      if (groupBy === 'day') {
        key = `${equipment_id}|${dateKey}`;
      } else if (groupBy === 'reason') {
        key = `${equipment_id}|${finalReason}`;
      } else {
        // default & explicit: day-reason
        key = `${equipment_id}|${dateKey}|${finalReason}`;
      }

      // Update accumulator
      if (!accumulator[key]) {
        accumulator[key] = { totalMinutes: 0, occurrences: 0 };
      }
      accumulator[key].totalMinutes += minutes;
      accumulator[key].occurrences += 1;
    }
  }

  // Convert to array of rows for easier use in REST responses
  const rows = Object.entries(accumulator).map(([key, value]) => {
    const parts = key.split('|');
    const equipment = Number(parts[0]);
    const totalMinutes = Number(value.totalMinutes.toFixed(1));
    const occurrences = value.occurrences;

    if (groupBy === 'day') {
      return {
        equipment_id: equipment,
        date: parts[1],
        total_minutes: totalMinutes,
        occurrences: occurrences
      };
    } else if (groupBy === 'reason') {
      return {
        equipment_id: equipment,
        reason: parts[1],
        total_minutes: totalMinutes,
        occurrences: occurrences
      };
    }
    // 'day-reason'
    return {
      equipment_id: equipment,
      date: parts[1],
      reason: parts.slice(2).join('|'),
      total_minutes: totalMinutes,
      occurrences: occurrences
    };
  });

  return {
    meta: {
      filters: {
        equipments,
        dateRange,
        groupBy
      },
      totalMergedIntervals: mergedTimeline.length,
      totalRows: rows.length
    },
    data: rows
  };
}

if (require.main === module) {
  const result = computeDowntimeAggregation();
  console.log('\n=== DAILY DOWNTIME SUMMARY ===');
  console.log('Equipment\tDate\t\tReason\t\t\t\tTotal (min)\tOccurrences');
  console.log('-------------------------------------------------------------------------------------------');
  for (const row of result.data) {
    const reason = row.reason || '-';
    const date   = row.date || '-';
    console.log(
      `${row.equipment_id}\t\t${date}\t${reason.padEnd(30)}\t${row.total_minutes
        .toFixed(1).padStart(8)}\t${row.occurrences}`
    );
  }
  console.log(`\nTotal merged intervals: ${result.meta.totalMergedIntervals}`);
}


module.exports = {
  computeDowntimeAggregation,
};