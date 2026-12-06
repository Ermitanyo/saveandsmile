const router = require('express').Router();
const leave = require('../controllers/leaveController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate, requirePermission('appointments.manage')); // clinic accounts only
router.get('/', leave.list);
router.post('/', requirePermission('schedule.own'), leave.create);
router.get('/:id/affected', leave.affected);
router.patch('/:id/review', requirePermission('leave.approve'), leave.review);
router.patch('/:id/cancel', requirePermission('schedule.own'), leave.cancel);

module.exports = router;
