const router = require('express').Router();
const express = require('express');
const patients = require('../controllers/patientController');
const imports = require('../controllers/importController');
const { authenticate, requirePermission } = require('../middleware/auth');

// Patient records are created by staff (walk-ins), by a patient for themselves when they create
// their account, or by a parent from "My family". There is no public form.
// Clinic only (staff and doctors)
router.use(authenticate);
router.get('/', requirePermission('patients.view'), patients.list);
router.post('/', requirePermission('patients.edit'), patients.create);
// Old records from a spreadsheet: the browser sends the CSV file as plain text (up to about 3,000 rows).
const csvBody = express.text({ type: ['text/csv', 'text/plain', 'application/vnd.ms-excel'], limit: '3mb' });
router.get('/import/template', requirePermission('patients.import'), imports.template);
router.post('/import/preview', requirePermission('patients.import'), csvBody, imports.preview);
router.post('/import', requirePermission('patients.import'), csvBody, imports.run);
router.get('/duplicates', requirePermission('patients.merge'), patients.duplicates);
router.get('/:id', requirePermission('patients.view'), patients.getOne);
router.put('/:id', requirePermission('patients.edit'), patients.update);
router.post('/:id/verify-identity', requirePermission('patients.edit'), patients.verifyIdentity);
router.post('/:id/merge', requirePermission('patients.merge'), patients.merge);
router.post('/:id/account', requirePermission('patients.merge'), patients.replaceAccount);
router.patch('/:id/online-booking', requirePermission('payments.waive'), patients.setOnlineBooking);
router.post('/:id/guardians', requirePermission('guardians.verify'), patients.linkGuardian);
router.post('/:id/guardians/:guardianshipId/verify', requirePermission('guardians.verify'), patients.verifyGuardian);
router.patch('/:id/guardians/:guardianshipId', requirePermission('guardians.verify'), patients.updateGuardian);

module.exports = router;
