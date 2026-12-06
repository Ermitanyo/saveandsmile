const router = require('express').Router();
const family = require('../controllers/familyController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate, requirePermission('family.manage'));
router.get('/', family.list);
router.post('/', family.addDependent);
router.put('/:recordId', family.updateDependent);

module.exports = router;
