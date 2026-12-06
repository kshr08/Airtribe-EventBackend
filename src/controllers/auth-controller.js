const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const { ApiError } = require('../utils/errors');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createAuthController({ store, jwtSecret, organizerEmails }) {
  async function register(req, res, next) {
    try {
      const body = req.body || {};
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = body.password;

      if (!name || name.length > 100 || !EMAIL_PATTERN.test(email) || email.length > 254) {
        throw new ApiError(400, 'INVALID_INPUT', 'Provide a valid name and email address.');
      }
      if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
        throw new ApiError(400, 'INVALID_INPUT', 'Password must be between 8 and 72 characters.');
      }
      if (store.usersByEmail.has(email)) {
        throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
      }

      const passwordHash = await bcrypt.hash(password, 12);
      if (store.usersByEmail.has(email)) {
        throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
      }

      const user = {
        id: randomUUID(),
        name,
        email,
        passwordHash,
        role: organizerEmails.has(email) ? 'organizer' : 'attendee',
        createdAt: new Date().toISOString()
      };
      store.users.set(user.id, user);
      store.usersByEmail.set(email, user.id);

      return res.status(201).json({
        user: { id: user.id, name: user.name, email: user.email, role: user.role }
      });
    } catch (error) {
      return next(error);
    }
  }

  async function login(req, res, next) {
    try {
      const body = req.body || {};
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = body.password;
      const userId = store.usersByEmail.get(email);
      const user = userId ? store.users.get(userId) : null;
      const passwordMatches = user && typeof password === 'string'
        ? await bcrypt.compare(password, user.passwordHash)
        : false;

      if (!passwordMatches) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      }

      const token = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '1h' });
      return res.json({
        token,
        tokenType: 'Bearer',
        expiresIn: 3600,
        user: { id: user.id, name: user.name, email: user.email, role: user.role }
      });
    } catch (error) {
      return next(error);
    }
  }

  return { register, login };
}

module.exports = { createAuthController };
