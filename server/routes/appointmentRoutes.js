const router = require('express').Router();
const appointments = require('../controllers/appointmentController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate);

router.post('/', appointments.create);
router.get('/', appointments.list);
router.post('/check-in', requirePermission('appointments.manage'), appointments.checkInLookup);
router.post('/walk-in', requirePermission('appointments.manage'), appointments.walkIn);
router.get('/:id', appointments.getOne);
router.patch('/:id/status', appointments.changeStatus);
router.patch('/:id/reschedule', appointments.reschedule); // clinic, or the patient inside the free windows
router.get('/:id/contacts', requirePermission('appointments.manage'), appointments.listContacts);
router.post('/:id/contacts', requirePermission('appointments.manage'), appointments.addContact);
router.post('/:id/waive-strike', requirePermission('payments.waive'), appointments.waiveStrike);
router.patch('/:id/notes', requirePermission('appointments.manage'), appointments.updateNotes);

module.exports = router;
