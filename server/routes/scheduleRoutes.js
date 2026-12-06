const router = require('express').Router();
const schedule = require('../controllers/scheduleController');
const { authenticate, requirePermission } = require('../middleware/auth');

// Opening hours and booking rules are shown on the public website, so reading them is public.
router.get('/', schedule.getSchedules);
router.put('/', authenticate, requirePermission('clinic.settings'), schedule.updateSchedules);

router.get('/settings', schedule.getSettings);
router.put('/settings', authenticate, requirePermission('clinic.settings'), schedule.updateSettings);

router.get('/blocked-dates', authenticate, requirePermission('appointments.manage'), schedule.listBlockedDates);
router.post('/blocked-dates', authenticate, requirePermission('clinic.settings'), schedule.createBlockedDate);
router.delete('/blocked-dates/:id', authenticate, requirePermission('clinic.settings'), schedule.deleteBlockedDate);

module.exports = router;
