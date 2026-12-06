const router = require('express').Router();

router.get('/health', (req, res) => res.json({ success: true, message: 'SaveandSmile API is running' }));
router.use('/auth', require('./authRoutes'));
router.use('/users', require('./userRoutes'));
router.use('/patients', require('./patientRoutes'));
router.use('/doctors', require('./doctorRoutes'));
router.use('/family', require('./familyRoutes'));
router.use('/payments', require('./paymentRoutes'));
router.use('/services', require('./serviceRoutes'));
router.use('/availability', require('./availabilityRoutes'));
router.use('/schedules', require('./scheduleRoutes'));
router.use('/appointments', require('./appointmentRoutes'));
router.use('/waitlist', require('./waitlistRoutes'));
router.use('/leave', require('./leaveRoutes'));
router.use('/dashboard', require('./dashboardRoutes'));
router.use('/notifications', require('./notificationRoutes'));

module.exports = router;
