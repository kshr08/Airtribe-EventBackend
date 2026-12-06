const express = require('express');
const { createAuthenticate, requireOrganizer } = require('../middleware/authenticate');

function createEventRouter({ store, jwtSecret, controller }) {
  const router = express.Router();
  const authenticate = createAuthenticate(store, jwtSecret);

  router.use(authenticate);
  router.get('/', controller.list);
  router.post('/', requireOrganizer, controller.create);
  router.get('/me/registrations', controller.registrations);
  router.get('/:id', controller.get);
  router.put('/:id', requireOrganizer, controller.update);
  router.delete('/:id', requireOrganizer, controller.remove);
  router.post('/:id/register', controller.register);
  router.delete('/:id/register', controller.cancelRegistration);

  return router;
}

module.exports = { createEventRouter };
