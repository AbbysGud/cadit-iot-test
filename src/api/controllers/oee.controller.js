const { main: buildProductionWindows } = require('../../oee/prepareProductionWindows');
const { main: buildAvailabilityDaily } = require('../../oee/availabilityFromStatus');
const { main: computeDailyMetrics }   = require('../../oee/dailyMetrics');
const { classifyOEE } = require('../../oeeCalculation');

// helpers
function parseEquipments(q) {
  if (!q) return null;
  const ids = q.split(',').map(s => Number(s.trim())).filter(Number.isFinite);
  return ids.length ? ids : null;
}
function parseDateRange(q) {
  if (!q) return null;
  const [from, to] = q.split(':');
  if (!from || !to) return null;
  return { from, to };
}

// utility to list days inclusive
function listDaysBetween(from, to) {
  const out = [];
  const start = new Date(from + 'T00:00:00Z');
  const end   = new Date(to   + 'T00:00:00Z');
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function filterDailyMap(dailyMap, equipments, dateRange) {
  // filter equipments
  const eqIds = equipments || Object.keys(dailyMap).map(Number);
  const result = {};
  for (const id of eqIds) {
    const perDay = dailyMap[id];
    if (!perDay) continue;
    let keys = Object.keys(perDay);
    if (dateRange) {
      const days = new Set(listDaysBetween(dateRange.from, dateRange.to));
      keys = keys.filter(k => days.has(k));
    }
    if (!keys.length) continue;
    result[id] = {};
    for (const k of keys) result[id][k] = perDay[k];
  }
  return result;
}

exports.getDaily = (req, res, next) => {
  try {
    const equipments = parseEquipments(req.query.equipments);
    const dateRange  = parseDateRange(req.query.dateRange);

    const prod = buildProductionWindows();
    const avail = buildAvailabilityDaily();
    const daily = computeDailyMetrics(prod, avail);
    const filtered = filterDailyMap(daily, equipments, dateRange);

    // shape a JSON similar to your printed table
    const rows = [];
    for (const id of Object.keys(filtered).map(Number).sort((a,b)=>a-b)) {
      for (const day of Object.keys(filtered[id]).sort()) {
        const r = filtered[id][day];
        const A = Number(r.A ?? r.A_value);
        const P = r.P, Q = r.Q, OEE = r.OEE;
        rows.push({
          equipment: id,
          date: day,
          A: A ?? null,
          P: P ?? null,
          Q: Q ?? null,
          OEE: OEE ?? null,
          category: OEE == null ? 'N/A' : classifyOEE(Number(OEE.toFixed(2)))
        });
      }
    }
    res.json({ meta: { equipments, dateRange }, rows });
  } catch (e) {
    next(e);
  }
};

exports.getPlantDaily = (req, res, next) => {
  try {
    const equipments = parseEquipments(req.query.equipments);
    const dateRange  = parseDateRange(req.query.dateRange);

    const prod = buildProductionWindows();
    const avail = buildAvailabilityDaily();
    const daily = computeDailyMetrics(prod, avail);

    // compute per-day averages across equipments, respecting filters
    const allDays = new Set();
    for (const id of Object.keys(daily)) {
      for (const d of Object.keys(daily[id])) allDays.add(d);
    }
    let days = Array.from(allDays).sort();
    if (dateRange) {
      const allowed = new Set(listDaysBetween(dateRange.from, dateRange.to));
      days = days.filter(d => allowed.has(d));
    }

    const rows = [];
    for (const day of days) {
      const ids = equipments || Object.keys(daily).map(Number);
      const records = ids.map(id => daily[id]?.[day]).filter(Boolean);
      if (!records.length) continue;

      const vals = k => records.map(r => (k === 'A' ? Number(r.A ?? r.A_value) : r[k])).filter(n => Number.isFinite(n));
      const A = avg(vals('A')), P = avg(vals('P')), Q = avg(vals('Q'));
      if (A == null || P == null || Q == null) continue;
      const OEE = A * P * Q;

      rows.push({ date: day, equipments: records.length, A, P, Q, OEE, category: classifyOEE(OEE) });
    }
    res.json({ meta: { equipments, dateRange }, rows });
  } catch (e) {
    next(e);
  }
};

exports.getOverall = (req, res, next) => {
  try {
    const equipments = parseEquipments(req.query.equipments);
    const dateRange  = parseDateRange(req.query.dateRange);

    const prod = buildProductionWindows();
    const avail = buildAvailabilityDaily();
    const daily = computeDailyMetrics(prod, avail);

    // average by equipment across selected days, then average across equipments
    const eqIds = equipments || Object.keys(daily).map(Number);
    const days = dateRange ? listDaysBetween(dateRange.from, dateRange.to) : null;

    const perEq = [];
    for (const id of eqIds) {
      const recs = daily[id]; if (!recs) continue;
      const keys = days ? days.filter(d => recs[d]) : Object.keys(recs);
      if (!keys.length) continue;
      const A = avg(keys.map(k => Number(recs[k].A ?? recs[k].A_value)));
      const P = avg(keys.map(k => recs[k].P));
      const Q = avg(keys.map(k => recs[k].Q));
      if (A == null || P == null || Q == null) continue;
      perEq.push({ A, P, Q });
    }
    if (!perEq.length) return res.json({ meta: { equipments, dateRange }, row: null });

    const A = avg(perEq.map(r => r.A));
    const P = avg(perEq.map(r => r.P));
    const Q = avg(perEq.map(r => r.Q));
    const OEE = A * P * Q;

    res.json({
      meta: { equipments: perEq.length, dateRange },
      row: { A, P, Q, OEE, category: classifyOEE(OEE) }
    });
  } catch (e) {
    next(e);
  }
};

function avg(arr) {
  const xs = arr.filter(n => Number.isFinite(n));
  if (!xs.length) return null;
  return xs.reduce((a,b)=>a+b,0)/xs.length;
}
