const router = require('express').Router();
const auth = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

// Register / login / logout / password reset are done with Supabase Auth in the browser
// (Supabase applies its own rate limits to those).
router.get('/me', authenticate, auth.me);
router.post('/patient-form', authenticate, auth.completePatientForm);

module.exports = router;
