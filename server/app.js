const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const paymentController = require('./controllers/paymentController');

const app = express();

app.disable('x-powered-by');
// Hosts such as Render put one proxy in front of the app. Trusting it lets the login rate limit
// see each visitor's real IP address (otherwise everyone would share one limit).
if (config.nodeEnv === 'production') app.set('trust proxy', 1);
// Security headers. The browser may only connect to this server and to our Supabase project
// (sign in, sign up, password reset). Without the Supabase address, logins on the live site fail.
const supabaseOrigins = config.supabase.url ? [config.supabase.url, config.supabase.url.replace(/^https:/, 'wss:')] : [];
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      connectSrc: ["'self'", ...supabaseOrigins],
      // The QR scanner (Scan check-in) reads the camera in a background worker it creates from a blob: address.
      workerSrc: ["'self'", 'blob:'],
    },
  },
}));
// Only the React app's address may call the API from a browser (the login token is sent in a header).
app.use(cors({ origin: config.clientOrigin }));
// Xendit webhook. No login: the secret x-callback-token header proves it came from Xendit.
app.post('/api/payments/webhook', express.json({ limit: '1mb' }), paymentController.webhook);
app.use(express.json({ limit: '100kb' }));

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
