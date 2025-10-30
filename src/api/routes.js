const router = require('express').Router();
const OeeCtrl = require('./controllers/oee.controller');
const DownCtrl = require('./controllers/downtime.controller');

router.get('/health', (req, res) => res.json({ ok: true }));

// OEE
router.get('/oee/daily', OeeCtrl.getDaily);                // table view
router.get('/oee/plant-daily', OeeCtrl.getPlantDaily);     // per day across equipments
router.get('/oee/overall', OeeCtrl.getOverall);            // multi-equip + multi-day average

// Downtime aggregation (Question 1)
router.get('/downtime/aggregate', DownCtrl.getAggregation);

module.exports = router;
