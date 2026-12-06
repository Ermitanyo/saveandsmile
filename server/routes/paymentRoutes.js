const router = require('express').Router();
const payments = require('../controllers/paymentController');
const { authenticate, requirePermission } = require('../middleware/auth');

// (The Xendit webhook is mounted in app.js, before the login check.)
router.use(authenticate);

// Lead doctor: payments report
router.get('/', requirePermission('reports.view'), payments.report);

// Patients (their own appointments) and the clinic
router.get('/appointment/:id', payments.listForAppointment);
router.post('/appointment/:id/checkout', requirePermission('booking.self'), payments.checkout);
router.post('/:id/refresh', payments.refresh);

// Clinic
router.post('/appointment/:id/manual', requirePermission('payments.record'), payments.recordManual);
router.post('/appointment/:id/waive', requirePermission('payments.waive'), payments.waive);
router.post('/:id/refund', requirePermission('payments.waive'), payments.refund);

module.exports = router;
