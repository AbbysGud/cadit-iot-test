/**
 * Quick validation for the production window preparation step.
 * This is not a full unit test framework, just a sanity check.
 */

const { main } = require('./oee/prepareProductionWindows');

function runTest() {
  const productionByEquipmentDay = main();

  console.log('\n=== QUICK INSPECTION ===');

  // Ambil equipment pertama
  const equipmentIds = Object.keys(productionByEquipmentDay);
  if (equipmentIds.length === 0) {
    console.error('ERROR: No equipment found. Expected at least 1 equipment.');
    return;
  }

  const firstEquip = equipmentIds[0];
  const days = Object.keys(productionByEquipmentDay[firstEquip]);

  if (days.length === 0) {
    console.error(`ERROR: Equipment ${firstEquip} has no days. Expected at least 1 day.`);
    return;
  }

  const firstDay = days[0];
  const windows = productionByEquipmentDay[firstEquip][firstDay];

  if (!Array.isArray(windows) || windows.length === 0) {
    console.error(`ERROR: No production windows for equipment ${firstEquip} on ${firstDay}.`);
    return;
  }

  const sample = windows[0];

  // Soft type checks
  if (!(sample.start instanceof Date)) {
    console.error('ERROR: sample.start is not a Date:', sample.start);
  }
  if (!(sample.end instanceof Date)) {
    console.error('ERROR: sample.end is not a Date:', sample.end);
  }
  if (typeof sample.plannedDurationSec !== 'number') {
    console.error('ERROR: plannedDurationSec is not number:', sample.plannedDurationSec);
  }
  if (typeof sample.plannedQty !== 'number') {
    console.error('ERROR: plannedQty is not number:', sample.plannedQty);
  }
  if (typeof sample.actualQty !== 'number') {
    console.error('ERROR: actualQty is not number:', sample.actualQty);
  }
  if (typeof sample.defectQty !== 'number') {
    console.error('ERROR: defectQty is not number:', sample.defectQty);
  }

  // Show a nice preview for human eyes
  console.log('Equipment tested :', firstEquip);
  console.log('Day tested       :', firstDay);
  console.log('Window count     :', windows.length);
  console.log('Sample window    :', {
    start: sample.start,
    end: sample.end,
    plannedDurationSec: sample.plannedDurationSec,
    plannedQty: sample.plannedQty,
    actualQty: sample.actualQty,
    defectQty: sample.defectQty
  });

  console.log('\nOK: Basic structure looks valid.\n');
}

runTest();
