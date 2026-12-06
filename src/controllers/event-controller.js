const { randomUUID } = require('node:crypto');
const { ApiError } = require('../utils/errors');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateEventInput(body, partial) {
  body = body || {};
  const fields = ['title', 'date', 'time', 'description'];
  const input = {};

  for (const field of fields) {
    if (partial && body[field] === undefined) {
      continue;
    }
    if (typeof body[field] !== 'string') {
      throw new ApiError(400, 'INVALID_INPUT', `${field} must be a string.`);
    }
    input[field] = body[field].trim();
  }

  if (!partial || input.title !== undefined) {
    if (!input.title || input.title.length > 150) {
      throw new ApiError(400, 'INVALID_INPUT', 'title must be between 1 and 150 characters.');
    }
  }
  if (!partial || input.date !== undefined) {
    const parsedDate = new Date(`${input.date}T00:00:00.000Z`);
    if (!DATE_PATTERN.test(input.date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== input.date) {
      throw new ApiError(400, 'INVALID_INPUT', 'date must be a valid calendar date in YYYY-MM-DD format.');
    }
  }
  if (!partial || input.time !== undefined) {
    if (!TIME_PATTERN.test(input.time)) {
      throw new ApiError(400, 'INVALID_INPUT', 'time must be in 24-hour HH:mm format.');
    }
  }
  if (!partial || input.description !== undefined) {
    if (!input.description || input.description.length > 5000) {
      throw new ApiError(400, 'INVALID_INPUT', 'description must be between 1 and 5000 characters.');
    }
  }

  if (partial && Object.keys(input).length === 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Provide at least one event field to update.');
  }

  return input;
}

function publicEvent(event) {
  return {
    id: event.id,
    title: event.title,
    date: event.date,
    time: event.time,
    description: event.description,
    organizerId: event.organizerId,
    participants: [...event.participants],
    createdAt: event.createdAt,
    updatedAt: event.updatedAt
  };
}

function createEventController({ store, sendRegistrationEmail }) {
  function list(req, res) {
    return res.json({ events: [...store.events.values()].map(publicEvent) });
  }

  function get(req, res, next) {
    const event = store.events.get(req.params.id);
    if (!event) {
      return next(new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.'));
    }
    return res.json({ event: publicEvent(event) });
  }

  function create(req, res, next) {
    try {
      const input = validateEventInput(req.body, false);
      const now = new Date().toISOString();
      const event = {
        id: randomUUID(),
        ...input,
        organizerId: req.user.id,
        participants: [],
        createdAt: now,
        updatedAt: now
      };
      store.events.set(event.id, event);
      return res.status(201).json({ event: publicEvent(event) });
    } catch (error) {
      return next(error);
    }
  }

  function update(req, res, next) {
    try {
      const event = store.events.get(req.params.id);
      if (!event) {
        throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
      }
      if (event.organizerId !== req.user.id) {
        throw new ApiError(403, 'FORBIDDEN', 'You can only manage events that you created.');
      }
      const input = validateEventInput(req.body, true);
      Object.assign(event, input, { updatedAt: new Date().toISOString() });
      return res.json({ event: publicEvent(event) });
    } catch (error) {
      return next(error);
    }
  }

  function remove(req, res, next) {
    const event = store.events.get(req.params.id);
    if (!event) {
      return next(new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.'));
    }
    if (event.organizerId !== req.user.id) {
      return next(new ApiError(403, 'FORBIDDEN', 'You can only manage events that you created.'));
    }
    store.events.delete(event.id);
    return res.status(204).end();
  }

  async function register(req, res, next) {
    const event = store.events.get(req.params.id);
    if (!event) {
      return next(new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.'));
    }
    if (req.user.role !== 'attendee') {
      return next(new ApiError(403, 'FORBIDDEN', 'Only attendees can register for events.'));
    }
    if (event.participants.includes(req.user.id)) {
      return next(new ApiError(409, 'ALREADY_REGISTERED', 'You are already registered for this event.'));
    }

    event.participants.push(req.user.id);
    try {
      await sendRegistrationEmail({
        to: req.user.email,
        name: req.user.name,
        event: publicEvent(event)
      });
    } catch (error) {
      event.participants = event.participants.filter((id) => id !== req.user.id);
      console.error('Registration email delivery failed:', error);
      return next(new ApiError(502, 'EMAIL_DELIVERY_FAILED', 'Registration could not be completed because the confirmation email was not sent.'));
    }

    return res.status(201).json({
      message: 'Registration confirmed. A confirmation email has been sent.',
      eventId: event.id
    });
  }

  function cancelRegistration(req, res, next) {
    const event = store.events.get(req.params.id);
    if (!event) {
      return next(new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.'));
    }
    const participantIndex = event.participants.indexOf(req.user.id);
    if (participantIndex === -1) {
      return next(new ApiError(404, 'REGISTRATION_NOT_FOUND', 'You are not registered for this event.'));
    }
    event.participants.splice(participantIndex, 1);
    return res.status(204).end();
  }

  function registrations(req, res) {
    const events = [...store.events.values()]
      .filter((event) => event.participants.includes(req.user.id))
      .map(publicEvent);
    return res.json({ events });
  }

  return { list, get, create, update, remove, register, cancelRegistration, registrations };
}

module.exports = { createEventController };
