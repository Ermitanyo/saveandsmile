const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const family = require('../controllers/familyController');
const { authenticate, requirePermission } = require('../middleware/auth');

// Guessing invite codes: at most 10 tries per account every 15 minutes.
const joinLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, message: 'Too many tries. Please wait 15 minutes and try again.', code: 'RATE_LIMITED' }),
});

router.use(authenticate, requirePermission('family.manage'));
router.get('/', family.list);
router.post('/', family.addDependent);
router.post('/join', joinLimit, family.joinWithCode);
router.delete('/me/bookers/:linkId', family.removeBooker);
router.put('/:recordId', family.updateDependent);
router.post('/:recordId/invite', family.createInvite);

module.exports = router;
