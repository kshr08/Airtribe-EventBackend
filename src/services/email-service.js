const nodemailer = require('nodemailer');

async function sendRegistrationEmail({ to, name, event }) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !EMAIL_FROM) {
    throw new Error('SMTP settings are incomplete; registration email could not be sent.');
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: SMTP_SECURE === 'true',
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD }
  });

  await transporter.sendMail({
    from: EMAIL_FROM,
    to,
    subject: `Registration confirmed: ${event.title}`,
    text: [
      `Hello ${name},`,
      '',
      `Your registration for "${event.title}" is confirmed.`,
      `Date: ${event.date}`,
      `Time: ${event.time}`,
      '',
      event.description
    ].join('\n')
  });
}

module.exports = { sendRegistrationEmail };
