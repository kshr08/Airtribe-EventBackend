const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

const JWT_SECRET = 'test-secret-that-is-long-enough-for-jwt';
const sentEmails = [];
let server;
let baseUrl;

async function request(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = response.status === 204 ? null : await response.json();
  return { response, payload };
}

async function register(email, name = 'Test User') {
  return request('/register', {
    method: 'POST',
    body: { name, email, password: 'strong-password-123' }
  });
}

async function login(email) {
  const result = await request('/login', {
    method: 'POST',
    body: { email, password: 'strong-password-123' }
  });
  return result.payload.token;
}

before(async () => {
  const app = createApp({
    jwtSecret: JWT_SECRET,
    organizerEmails: new Set(['organizer@example.com']),
    sendRegistrationEmail: async (email) => sentEmails.push(email)
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test('registers users with allow-listed organizer roles and logs in', async () => {
  const missingBody = await request('/register', { method: 'POST' });
  assert.equal(missingBody.response.status, 400);

  const attendee = await register('attendee@example.com');
  const organizer = await register('organizer@example.com', 'Event Organizer');

  assert.equal(attendee.response.status, 201);
  assert.equal(attendee.payload.user.role, 'attendee');
  assert.equal(organizer.response.status, 201);
  assert.equal(organizer.payload.user.role, 'organizer');
  assert.equal(Object.hasOwn(attendee.payload.user, 'passwordHash'), false);

  const token = await login('organizer@example.com');
  assert.equal(typeof token, 'string');
});

test('requires authentication and restricts event creation to organizers', async () => {
  const unauthenticated = await request('/events');
  assert.equal(unauthenticated.response.status, 401);

  const attendeeToken = await login('attendee@example.com');
  const forbidden = await request('/events', {
    method: 'POST',
    token: attendeeToken,
    body: { title: 'Meetup', date: '2027-01-15', time: '10:30', description: 'A virtual meetup.' }
  });
  assert.equal(forbidden.response.status, 403);
});

test('organizer creates an event and an attendee registers and receives email', async () => {
  const organizerToken = await login('organizer@example.com');
  const attendeeToken = await login('attendee@example.com');
  const created = await request('/events', {
    method: 'POST',
    token: organizerToken,
    body: { title: 'Launch Event', date: '2027-01-15', time: '10:30', description: 'Product launch.' }
  });
  assert.equal(created.response.status, 201);

  const eventId = created.payload.event.id;
  const registration = await request(`/events/${eventId}/register`, {
    method: 'POST',
    token: attendeeToken
  });
  assert.equal(registration.response.status, 201);
  assert.equal(sentEmails.at(-1).to, 'attendee@example.com');

  const duplicate = await request(`/events/${eventId}/register`, {
    method: 'POST',
    token: attendeeToken
  });
  assert.equal(duplicate.response.status, 409);

  const registrations = await request('/events/me/registrations', { token: attendeeToken });
  assert.equal(registrations.payload.events.length, 1);
  assert.equal(registrations.payload.events[0].id, eventId);

  const attendeeUpdate = await request(`/events/${eventId}`, {
    method: 'PUT',
    token: attendeeToken,
    body: { title: 'Unauthorized update' }
  });
  assert.equal(attendeeUpdate.response.status, 403);

  const updated = await request(`/events/${eventId}`, {
    method: 'PUT',
    token: organizerToken,
    body: { title: 'Updated Launch Event' }
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.payload.event.title, 'Updated Launch Event');

  const cancelled = await request(`/events/${eventId}/register`, {
    method: 'DELETE',
    token: attendeeToken
  });
  assert.equal(cancelled.response.status, 204);
  const noRegistrations = await request('/events/me/registrations', { token: attendeeToken });
  assert.equal(noRegistrations.payload.events.length, 0);

  const deleted = await request(`/events/${eventId}`, {
    method: 'DELETE',
    token: organizerToken
  });
  assert.equal(deleted.response.status, 204);
  const missingEvent = await request(`/events/${eventId}`, { token: organizerToken });
  assert.equal(missingEvent.response.status, 404);
});

test('does not retain a registration if confirmation email delivery fails', async () => {
  const app = createApp({
    jwtSecret: JWT_SECRET,
    organizerEmails: new Set(['mail-organizer@example.com']),
    sendRegistrationEmail: async () => { throw new Error('SMTP unavailable'); }
  });
  const isolatedServer = app.listen(0);
  await new Promise((resolve) => isolatedServer.once('listening', resolve));
  const isolatedUrl = `http://127.0.0.1:${isolatedServer.address().port}`;

  try {
    const post = async (path, body, token) => {
      const response = await fetch(`${isolatedUrl}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(body)
      });
      return { response, payload: response.status === 204 ? null : await response.json() };
    };
    await post('/register', { name: 'Organizer', email: 'mail-organizer@example.com', password: 'strong-password-123' });
    await post('/register', { name: 'Attendee', email: 'mail-attendee@example.com', password: 'strong-password-123' });
    const organizerLogin = await post('/login', { email: 'mail-organizer@example.com', password: 'strong-password-123' });
    const attendeeLogin = await post('/login', { email: 'mail-attendee@example.com', password: 'strong-password-123' });
    const event = await post('/events', {
      title: 'Mail Test',
      date: '2027-01-15',
      time: '10:30',
      description: 'Test email failure.'
    }, organizerLogin.payload.token);
    const result = await post(`/events/${event.payload.event.id}/register`, {}, attendeeLogin.payload.token);

    assert.equal(result.response.status, 502);
    const registrations = await fetch(`${isolatedUrl}/events/me/registrations`, {
      headers: { authorization: `Bearer ${attendeeLogin.payload.token}` }
    });
    assert.deepEqual((await registrations.json()).events, []);
  } finally {
    await new Promise((resolve, reject) => {
      isolatedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});
