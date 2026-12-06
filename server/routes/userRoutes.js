const router = require('express').Router();
const users = require('../controllers/userController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate);

// Own account (every role)
router.get('/me', users.getMe);
router.put('/me', users.updateMe);

// Staff and doctor accounts (lead doctor only)
router.get('/accounts', requirePermission('accounts.manage'), users.listAccounts);
router.post('/accounts', requirePermission('accounts.manage'), users.createAccount);
router.patch('/:id/status', requirePermission('accounts.manage'), users.setUserStatus);
router.put('/:id/doctor-profile', requirePermission('accounts.manage'), users.updateDoctorProfile);

module.exports = router;
