/**
 * Utility functions for working with time intervals in this project.
 *
 * These helpers are used to:
 * - Parse timestamp strings from the input JSON files
 * - Compute durations between two timestamps
 * - Split a single time interval across midnight boundaries (required by the spec)
 * - Format dates into a stable "YYYY-MM-DD" key for daily aggregation
 *
 * NOTE:
 * The assessment requires that when a status interval crosses midnight,
 * it must be treated as separate day segments
 * (e.g. 23:00-24:00 and 00:00-03:00 are counted on different dates):contentReference[oaicite:2]{index=2}.
 */


/**
 * Convert a timestamp string from the dataset into a JavaScript Date object.
 *
 * The dataset uses timestamps like "2024/12/1 03:45:30".
 * JavaScript Date parsing is more reliable with "YYYY-MM-DD HH:MM:SS".
 * So we normalize the string by replacing '/' with '-'.
 *
 * @param {string} timestampStr - e.g. "2024/12/1 03:45:30"
 * @returns {Date} Parsed Date object
 */
function parseTimestamp(timestampStr) {
  if (typeof timestampStr !== 'string') {
    throw new Error('parseTimestamp: timestampStr must be a string');
  }

  // Step 1: replace "/" with "-" so "2024/12/1" -> "2024-12-1"
  const normalized = timestampStr.replaceAll('/', '-');

  // Step 2: build Date
  const dateObj = new Date(normalized);

  if (Number.isNaN(dateObj.getTime())) {
    throw new Error(
      `parseTimestamp: failed to parse timestamp "${timestampStr}" (normalized: "${normalized}")`
    );
  }

  return dateObj;
}


/**
 * Format a Date object into "YYYY-MM-DD".
 * This is used as a stable daily key for grouping and aggregation.
 *
 * @param {Date} dateObj
 * @returns {string} e.g. "2024-12-01"
 */
function formatDateKey(dateObj) {
  const year = dateObj.getFullYear();

  // getMonth() returns 0-11, so +1
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');

  const day = String(dateObj.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}


/**
 * Compute the duration between two Date objects in minutes.
 *
 * @param {Date} startDate
 * @param {Date} endDate
 * @returns {number} durationMinutes - may be fractional (e.g. 42.5 minutes)
 */
function getDurationMinutes(startDate, endDate) {
  const msDiff = endDate - startDate; // milliseconds difference

  if (msDiff < 0) {
    throw new Error('getDurationMinutes: endDate is earlier than startDate');
  }

  const minutes = msDiff / 1000 / 60;
  return minutes;
}


/**
 * Internal helper:
 * Given a Date object, return a new Date that represents
 * the "next midnight" that follows that timestamp.
 *
 * Example:
 *   input : 2024-12-01 22:05:21
 *   output: 2024-12-02 00:00:00
 *
 * @param {Date} d
 * @returns {Date}
 */
function getNextMidnight(d) {
  const next = new Date(d);
  // setHours(24,0,0,0) means move to "tomorrow at 00:00:00"
  next.setHours(24, 0, 0, 0);
  return next;
}


/**
 * Split an interval [startDate, endDate] into one or more
 * same-day segments. This is required because the problem
 * statement says that if a status spans across midnight,
 * it must be divided into separate day periods:contentReference[oaicite:3]{index=3}.
 *
 * For each returned segment, we also attach:
 * - start: Date
 * - end: Date
 * - dateKey: "YYYY-MM-DD" for the day the segment belongs to
 *
 * Example:
 *   start = 2024-12-01 22:05:21
 *   end   = 2024-12-02 00:27:41
 *
 *   returns [
 *     {
 *       start: 2024-12-01 22:05:21,
 *       end:   2024-12-02 00:00:00,
 *       dateKey: "2024-12-01"
 *     },
 *     {
 *       start: 2024-12-02 00:00:00,
 *       end:   2024-12-02 00:27:41,
 *       dateKey: "2024-12-02"
 *     }
 *   ]
 *
 * If the interval does NOT cross midnight, it will just
 * return one segment.
 *
 * @param {Date} startDate
 * @param {Date} endDate
 * @returns {Array<{start: Date, end: Date, dateKey: string}>}
 */
function splitIntervalByMidnight(startDate, endDate) {
  if (endDate < startDate) {
    throw new Error('splitIntervalByMidnight: endDate is earlier than startDate');
  }

  const segments = [];

  // We'll move "cursorStart" forward chunk by chunk until we cover the whole interval.
  let cursorStart = new Date(startDate);

  while (true) {
    const nextMidnight = getNextMidnight(cursorStart);

    if (endDate <= nextMidnight) {
      // Case 1: The end is before (or exactly at) the next midnight.
      // So this final slice goes from cursorStart -> endDate.
      segments.push({
        start: new Date(cursorStart),
        end: new Date(endDate),
        dateKey: formatDateKey(cursorStart),
      });
      break;
    } else {
      // Case 2: The interval crosses midnight.
      // We close the current slice at nextMidnight,
      // then continue looping from nextMidnight.
      segments.push({
        start: new Date(cursorStart),
        end: new Date(nextMidnight),
        dateKey: formatDateKey(cursorStart),
      });

      // Move cursorStart to midnight (which is now the start of the next day).
      cursorStart = nextMidnight;
    }
  }

  return segments;
}


// Export all helper functions so other modules (aggregation, OEE) can reuse them.
module.exports = {
  parseTimestamp,
  formatDateKey,
  getDurationMinutes,
  splitIntervalByMidnight,
};
