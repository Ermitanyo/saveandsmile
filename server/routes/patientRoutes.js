const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const patients = require('../controllers/patientController');
const { authenticate, requirePermission } = require('../middleware/auth');

// Public patient sign-up form (opened from the clinic's QR code). No login needed, so it is
// rate-limited: at most 10 forms per 15 minutes from one network.
const selfRegisterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many forms were sent from this network. Please wait a few minutes or ask the front desk.', code: 'RATE_LIMITED' },
});
router.post('/self-register', selfRegisterLimiter, patients.selfRegister);

// Everything below is for the clinic (staff and doctors)
router.use(authenticate);
router.get('/', requirePermission('patients.view'), patients.list);
router.post('/', requirePermission('patients.edit'), patients.create);
router.get('/:id', requirePermission('patients.view'), patients.getOne);
router.put('/:id', requirePermission('patients.edit'), patients.update);
router.post('/:id/guardians/:guardianshipId/verify', requirePermission('guardians.verify'), patients.verifyGuardian);
router.patch('/:id/guardians/:guardianshipId', requirePermission('guardians.verify'), patients.updateGuardian);

module.exports = router;
