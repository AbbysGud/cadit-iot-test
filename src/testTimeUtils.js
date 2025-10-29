const {
  parseTimestamp,
  formatDateKey,
  getDurationMinutes,
  splitIntervalByMidnight,
} = require('./utils/timeUtils');

// 1. Test parsing
const s = parseTimestamp("2024/12/1 22:05:21");
const e = parseTimestamp("2024/12/2 00:27:41");

console.log("start:", s);
console.log("end  :", e);

// 2. Test dateKey
console.log("dateKey(start):", formatDateKey(s));
console.log("dateKey(end)  :", formatDateKey(e));

// 3. Test duration
console.log("duration minutes:", getDurationMinutes(s, e));

// 4. Test split across midnight
const pieces = splitIntervalByMidnight(s, e);
console.log("split pieces:");
for (const p of pieces) {
  console.log({
    start: p.start,
    end: p.end,
    dateKey: p.dateKey,
    durationMin: getDurationMinutes(p.start, p.end),
  });
}
