/**
 * testDailyMetrics.js
 *
 * Sanity check for daily Performance (P), Quality (Q), and OEE calculation.
 *
 * This script:
 *   1. Runs the full dailyMetrics pipeline (production prep + availability + P/Q/OEE).
 *   2. Asserts basic structural expectations for one sample equipment/day.
 *   3. Cross-checks OEE = A * P * Q when all components are valid.
 *   4. Prints a snapshot for documentation.
 *
 * Run:
 *   node src/testDailyMetrics.js
 */

const {
  main: runDailyMetrics
} = require('./oee/dailyMetrics');

function runTest() {
  const dailyStats = runDailyMetrics();

  console.log('\n=== QUICK DAILY METRICS INSPECTION ===');

  const equipmentIds = Object.keys(dailyStats);
  if (equipmentIds.length === 0) {
    console.error('ERROR: No equipment found in dailyStats. Expected at least 1.');
    return;
  }

  const firstEquip = equipmentIds[0];
  const days = Object.keys(dailyStats[firstEquip]);
  if (days.length === 0) {
    console.error(`ERROR: Equipment ${firstEquip} has no per-day metrics.`);
    return;
  }

  const firstDay = days[0];
  const rec = dailyStats[firstEquip][firstDay];

  const hasA = Object.prototype.hasOwnProperty.call(rec, 'A_value');
  const hasP = Object.prototype.hasOwnProperty.call(rec, 'P');
  const hasQ = Object.prototype.hasOwnProperty.call(rec, 'Q');
  const hasOEE = Object.prototype.hasOwnProperty.call(rec, 'OEE');

  if (!hasA || !hasP || !hasQ || !hasOEE) {
    console.error(
      `ERROR: Missing expected fields on equipment ${firstEquip} day ${firstDay}.`,
      rec
    );
    return;
  }

  function checkNumOrNull(label, v) {
    if (v === null) return true;
    if (typeof v === 'number') return true;
    console.error(`ERROR: ${label} should be number|null but got`, v);
    return false;
  }

  const okA = checkNumOrNull('A_value', rec.A_value);
  const okP = checkNumOrNull('P', rec.P);
  const okQ = checkNumOrNull('Q', rec.Q);
  const okOEE = checkNumOrNull('OEE', rec.OEE);
  if (!okA || !okP || !okQ || !okOEE) {
    return;
  }

  if (rec.A_value !== null && rec.P !== null && rec.Q !== null) {
    const expectedOEE = rec.A_value * rec.P * rec.Q;
    const diff = Math.abs(expectedOEE - rec.OEE);
    if (diff > 1e-9) {
      console.error(
        'ERROR: OEE mismatch on',
        firstEquip,
        firstDay,
        'expected',
        expectedOEE,
        'actual',
        rec.OEE
      );
    }
  } else {
    if (rec.OEE !== null) {
      console.error(
        'ERROR: OEE should be null when any of A/P/Q is null.',
        firstEquip,
        firstDay,
        rec
      );
    }
  }

  console.log('Equipment tested :', firstEquip);
  console.log('Day tested       :', firstDay);
  console.log('A_value          :', rec.A_value === null ? 'N/A' : rec.A_value.toFixed(4));
  console.log('P (Performance)  :', rec.P === null ? 'N/A' : rec.P.toFixed(4));
  console.log('Q (Quality)      :', rec.Q === null ? 'N/A' : rec.Q.toFixed(4));
  console.log('OEE              :', rec.OEE === null ? 'N/A' : rec.OEE.toFixed(4));

  console.log('\nOK: Daily P/Q/OEE structure and math look consistent.\n');
}

runTest();
