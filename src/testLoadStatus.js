const {
  loadStatusData,
  loadManualStatusData,
} = require('./utils/mergeUtils');

console.log('--- AUTOMATIC STATUS (status.json) ---');
const autoData = loadStatusData();
console.log('count:', autoData.length);
console.log(autoData.slice(0, 100)); // preview

console.log('\n--- MANUAL STATUS (manual_status.json) ---');
const manualData = loadManualStatusData();
console.log('count:', manualData.length);
console.log(manualData.slice(0, 100)); // preview
