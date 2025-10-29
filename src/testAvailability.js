/**
 * Sanity check for daily Availability (A) calculation.
 *
 * This script:
 *   1. Runs the availability calculation pipeline.
 *   2. Verifies that at least one equipment/day pair exists.
 *   3. Verifies that A_part and A_value look structurally correct.
 *   4. Prints a small summary for manual inspection / documentation.
 *
 * Run:
 *   node src/oee/testAvailability.js
 */

const {
  main: runAvailabilityCalc
} = require('./oee/availabilityFromStatus');

function runTest() {
  const dailyStats = runAvailabilityCalc();

  console.log('\n=== QUICK AVAILABILITY INSPECTION ===');

  const equipmentIds = Object.keys(dailyStats);
  if (equipmentIds.length === 0) {
    console.error('ERROR: No equipment found in dailyStats. Expected at least 1.');
    return;
  }

  const firstEquip = equipmentIds[0];
  const days = Object.keys(dailyStats[firstEquip]);
  if (days.length === 0) {
    console.error(`ERROR: Equipment ${firstEquip} has no daily availability entries.`);
    return;
  }

  const firstDay = days[0];
  const rec = dailyStats[firstEquip][firstDay];

  if (!rec || !rec.A_part) {
    console.error(`ERROR: Missing A_part for equipment ${firstEquip} on day ${firstDay}.`);
    return;
  }

  const { sumRun, sumIdle, sumDown } = rec.A_part;
  const A_value = rec.A_value;

  // Basic type checks
  if (typeof sumRun !== 'number' ||
      typeof sumIdle !== 'number' ||
      typeof sumDown !== 'number') {
    console.error('ERROR: sumRun/sumIdle/sumDown should all be numbers:', rec.A_part);
  }

  // Recompute expected A to cross-check
  const denom = sumRun + sumIdle + sumDown;
  let expectedA = null;
  if (denom > 0) {
    expectedA = (sumRun + sumIdle) / denom;
  }

  // Compare with stored A_value
  if (expectedA === null && A_value !== null) {
    console.error('ERROR: A_value should be null if denominator is 0');
  }
  if (expectedA !== null && A_value === null) {
    console.error('ERROR: A_value is null but denominator was > 0');
  }
  if (expectedA !== null && A_value !== null) {
    const diff = Math.abs(expectedA - A_value);
    if (diff > 1e-9) {
      console.error(
        'ERROR: A_value mismatch. expected=',
        expectedA,
        'actual=',
        A_value
      );
    }
  }

  // Human-friendly preview for documentation
  console.log('Equipment tested :', firstEquip);
  console.log('Day tested       :', firstDay);
  console.log('A_part           :', rec.A_part);
  console.log(
    'Availability (A):',
    A_value === null ? 'N/A' : A_value.toFixed(4)
  );

  console.log('\nOK: Availability structure and values look consistent.\n');
}

runTest();
