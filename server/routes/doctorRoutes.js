const router = require('express').Router();
const doctors = require('../controllers/doctorController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.get('/', doctors.list); // public: doctors patients can choose

// Regular duty days (which weekdays each doctor works; hours follow the clinic)
router.get('/duty', authenticate, requirePermission('appointments.manage'), doctors.getDuty);
router.put('/:doctorId/duty', authenticate, requirePermission('leave.approve'), doctors.updateDuty);
// One-off absences are leave requests: /api/leave

module.exports = router;
