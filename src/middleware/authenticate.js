const jwt = require('jsonwebtoken');
const { ApiError } = require('../utils/errors');

function createAuthenticate(store, jwtSecret) {
  return function authenticate(req, res, next) {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return next(new ApiError(401, 'AUTHENTICATION_REQUIRED', 'A bearer token is required.'));
    }

    try {
      const payload = jwt.verify(token, jwtSecret);
      const user = store.users.get(payload.sub);
      if (!user) {
        throw new Error('Token user no longer exists.');
      }
      req.user = user;
      return next();
    } catch (error) {
      return next(new ApiError(401, 'INVALID_TOKEN', 'The bearer token is invalid or expired.'));
    }
  };
}

function requireOrganizer(req, res, next) {
  if (req.user.role !== 'organizer') {
    return next(new ApiError(403, 'FORBIDDEN', 'Only event organizers can perform this action.'));
  }
  return next();
}

module.exports = { createAuthenticate, requireOrganizer };
