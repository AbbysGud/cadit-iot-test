const {
  loadStatusData,
  loadManualStatusData,
  mergeStatus,
} = require('./utils/mergeUtils');

// 1. load raw normalized data
const autoData = loadStatusData();
const manualData = loadManualStatusData();

// 2. merge with manual priority
const merged = mergeStatus(autoData, manualData);

console.log('total intervals after merge:', merged.length);

// 3. Inspect a small sample for one equipment (e.g. equipment 1)
const eq1 = merged.filter(x => x.equipment_id === 1);

// Print first ~10 intervals for equipment 1
console.log('equipment 1 first intervals:');
for (const row of eq1.slice(0, 10)) {
  console.log({
    start: row.start,
    end: row.end,
    source: row.source,
    status: row.status,
    reason: row.reason,
  });
}

// 4. Sanity check: ensure no overlap within eq1 final timeline
// Check pairwise consecutive intervals.
let overlapsFound = false;
for (let i = 0; i < eq1.length - 1; i++) {
  const curr = eq1[i];
  const next = eq1[i + 1];

  // Only consider as potential overlap if time ranges intersect
  if (curr.end > next.start) {
    console.warn('POSSIBLE OVERLAP DETECTED:', { curr, next });
    overlapsFound = true;
    break;
  }
}
console.log('overlapsFound?', overlapsFound);