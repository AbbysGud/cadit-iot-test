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

console.log(`Total merged intervals: ${mergedTimeline.length}`);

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

  // Skip non-downtime intervals
  if (status !== 'DOWN') continue;

  // Split intervals that cross midnight into separate day segments
  const segments = splitIntervalByMidnight(start, end);

  for (const seg of segments) {
    const minutes = getDurationMinutes(seg.start, seg.end);
    const dateKey = formatDateKey(seg.start);

    // Choose reason according to data source
    const finalReason =
      source === 'manual' ? reason || 'Manual Reason Missing' : 'Status Down';

    // Construct unique key for aggregation
    const key = `${equipment_id}|${dateKey}|${finalReason}`;

    // Update accumulator
    if (!accumulator[key]) {
      accumulator[key] = { totalMinutes: 0, occurrences: 0 };
    }
    accumulator[key].totalMinutes += minutes;
    accumulator[key].occurrences += 1;
  }
}

/**
 * Step 5: Print the final daily downtime summary table.
 */
console.log('\n=== DAILY DOWNTIME SUMMARY ===');
console.log('Equipment\tDate\t\tReason\t\t\t\tTotal (min)\tOccurrences');
console.log('------------------------------------------------------------------');

for (const [key, value] of Object.entries(accumulator)) {
  const [equip, date, reason] = key.split('|');
  const { totalMinutes, occurrences } = value;

  console.log(
    `${equip}\t\t${date}\t${reason.padEnd(30)}\t${totalMinutes
      .toFixed(1)
      .padStart(8)}\t${occurrences}`
  );
}
