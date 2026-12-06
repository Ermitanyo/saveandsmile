const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const config = require('./config');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const paymentController = require('./controllers/paymentController');

const app = express();

app.disable('x-powered-by');
// Hosts such as Render put one proxy in front of the app. Trusting it lets the login rate limit
// see each visitor's real IP address (otherwise everyone would share one limit).
if (config.nodeEnv === 'production') app.set('trust proxy', 1);
app.use(helmet());
// Only the React app's address may call the API with cookies.
app.use(cors({ origin: config.clientOrigin, credentials: true }));
// Xendit webhook. No login: the secret x-callback-token header proves it came from Xendit.
app.post('/api/payments/webhook', express.json({ limit: '1mb' }), paymentController.webhook);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.use('/api', routes);
app.use('/api', notFound); // unknown /api/... URL -> JSON 404

// In production the built React app (client/dist) is served by this same server.
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (config.nodeEnv === 'production' && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use(errorHandler);

module.exports = app;
