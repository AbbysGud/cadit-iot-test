const { computeDowntimeAggregation } = require('../../downtimeAggregation');

exports.getAggregation = (req, res, next) => {
  try {
    const equipments = req.query.equipments
      ? req.query.equipments.split(',').map(s => Number(s.trim())).filter(Number.isFinite)
      : null;
    const dateRange = req.query.dateRange
      ? { from: req.query.dateRange.split(':')[0], to: req.query.dateRange.split(':')[1] }
      : null;
    const groupBy = req.query.groupBy || 'day';

    const result = computeDowntimeAggregation({ equipments, dateRange, groupBy });
    res.json(result);
  } catch (e) {
    next(e);
  }
};
