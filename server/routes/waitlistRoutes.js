const router = require('express').Router();
const waitlist = require('../controllers/waitlistController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate, requirePermission('appointments.manage'));
router.get('/', waitlist.list);
router.post('/', waitlist.add);
router.patch('/:id', waitlist.update);

module.exports = router;
