const router = require('express').Router();
const appointments = require('../controllers/appointmentController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate);

router.post('/', appointments.create);
router.get('/', appointments.list);
router.post('/check-in', requirePermission('appointments.manage'), appointments.checkInLookup);
router.get('/:id', appointments.getOne);
router.patch('/:id/status', appointments.changeStatus);
router.patch('/:id/reschedule', requirePermission('appointments.manage'), appointments.reschedule);
router.patch('/:id/notes', requirePermission('appointments.manage'), appointments.updateNotes);

module.exports = router;
