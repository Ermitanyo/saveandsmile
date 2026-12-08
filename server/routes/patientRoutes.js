const router = require('express').Router();
const patients = require('../controllers/patientController');
const { authenticate, requirePermission } = require('../middleware/auth');

// Patient records are created by staff (walk-ins), by a patient for themselves when they create
// their account, or by a parent from "My family". There is no public form.
// Clinic only (staff and doctors)
router.use(authenticate);
router.get('/', requirePermission('patients.view'), patients.list);
router.post('/', requirePermission('patients.edit'), patients.create);
router.get('/duplicates', requirePermission('patients.merge'), patients.duplicates);
router.get('/:id', requirePermission('patients.view'), patients.getOne);
router.put('/:id', requirePermission('patients.edit'), patients.update);
router.post('/:id/merge', requirePermission('patients.merge'), patients.merge);
router.post('/:id/account', requirePermission('patients.merge'), patients.replaceAccount);
router.patch('/:id/online-booking', requirePermission('payments.waive'), patients.setOnlineBooking);
router.post('/:id/guardians', requirePermission('guardians.verify'), patients.linkGuardian);
router.post('/:id/guardians/:guardianshipId/verify', requirePermission('guardians.verify'), patients.verifyGuardian);
router.patch('/:id/guardians/:guardianshipId', requirePermission('guardians.verify'), patients.updateGuardian);

module.exports = router;
