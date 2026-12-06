const express = require('express');
const helmet = require('helmet');
const { createStore } = require('./data/store');
const { createAuthController } = require('./controllers/auth-controller');
const { createEventController } = require('./controllers/event-controller');
const { createAuthRouter } = require('./routes/auth-routes');
const { createEventRouter } = require('./routes/event-routes');
const { sendRegistrationEmail } = require('./services/email-service');
const { errorHandler } = require('./middleware/error-handler');

function createApp(options = {}) {
  const store = options.store || createStore();
  const jwtSecret = options.jwtSecret || process.env.JWT_SECRET;
  if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set and contain at least 32 characters.');
  }
  const organizerEmails = options.organizerEmails || new Set(
    (process.env.ORGANIZER_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
  const mailer = options.sendRegistrationEmail || sendRegistrationEmail;
  const authController = createAuthController({ store, jwtSecret, organizerEmails });
  const eventController = createEventController({ store, sendRegistrationEmail: mailer });

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/', createAuthRouter(authController));
  app.use('/events', createEventRouter({ store, jwtSecret, controller: eventController }));
  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
  });
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
