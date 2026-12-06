const router = require('express').Router();
const services = require('../controllers/serviceController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.get('/', services.listActive); // public
router.get('/all', authenticate, requirePermission('appointments.manage'), services.listAll);
router.post('/', authenticate, requirePermission('services.manage'), services.create);
router.put('/:id', authenticate, requirePermission('services.manage'), services.update);
router.patch('/:id/status', authenticate, requirePermission('services.manage'), services.setStatus);

module.exports = router;
