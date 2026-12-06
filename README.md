# Virtual Event Backend

An Express REST API for user authentication, event management, and attendee registrations. User and event records are held in process memory, so they are lost when the server restarts and are not shared across instances.

## Setup

Requires Node.js 20 or newer.

```sh
npm install
```

Copy `.env.example` to `.env`, set a unique `JWT_SECRET` of at least 32 characters, and configure SMTP before accepting registrations. Emails in `ORGANIZER_EMAILS` receive the organizer role; all other newly registered users are attendees. This prevents users from choosing their own privileged role.

```sh
npm start
npm test
```

The API listens on port `3000` unless `PORT` is set. `GET /health` is a public health check. Every `/events` endpoint requires `Authorization: Bearer <token>`.

## API

- `POST /register` — `{ "name", "email", "password" }`; creates an attendee or an allow-listed organizer.
- `POST /login` — `{ "email", "password" }`; returns a one-hour JWT and the user's public profile.
- `GET /events` — list events.
- `GET /events/:id` — get an event.
- `POST /events` — organizer creates an event with `{ "title", "date": "YYYY-MM-DD", "time": "HH:mm", "description" }`.
- `PUT /events/:id` — owning organizer updates one or more event fields.
- `DELETE /events/:id` — owning organizer deletes an event.
- `POST /events/:id/register` — attendee registers; returns success only after the confirmation email is sent. A failed delivery rolls back the registration.
- `DELETE /events/:id/register` — attendee cancels their registration.
- `GET /events/me/registrations` — list the authenticated user's registrations.

Passwords are hashed with bcryptjs. The API returns JSON errors with an `error.code` and `error.message`; invalid inputs return `400`, unauthenticated requests `401`, and insufficient permissions `403`.
