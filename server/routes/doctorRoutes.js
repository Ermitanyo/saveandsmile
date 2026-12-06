const router = require('express').Router();
const doctors = require('../controllers/doctorController');
const { authenticate, requireRole } = require('../middleware/auth');

router.get('/', doctors.list); // public: doctors patients can choose

// ":doctorId" is "me" or a number (lead doctor only for other doctors; checked in the controller)
router.get('/:doctorId/schedule', authenticate, requireRole('doctor'), doctors.getSchedule);
router.put('/:doctorId/schedule', authenticate, requireRole('doctor'), doctors.updateSchedule);
router.post('/:doctorId/time-off', authenticate, requireRole('doctor'), doctors.addTimeOff);
router.delete('/:doctorId/time-off/:id', authenticate, requireRole('doctor'), doctors.removeTimeOff);

module.exports = router;
