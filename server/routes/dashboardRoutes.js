const router = require('express').Router();
const dashboard = require('../controllers/dashboardController');
const { authenticate, requireRole, requirePermission } = require('../middleware/auth');

router.use(authenticate);
router.get('/patient', requireRole('patient'), dashboard.patient);
router.get('/staff', requirePermission('appointments.manage'), dashboard.staff);

module.exports = router;
