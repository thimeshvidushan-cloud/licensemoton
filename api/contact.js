'use strict';

const { sendJson, methodNotAllowed, readJson, requireSameOrigin } = require('../server/lib/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const attempts = new Map();

function clean(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  if (!requireSameOrigin(req, res)) return;

  try {
    const body = await readJson(req);

    // Quietly accept bot submissions caught by the hidden honeypot.
    if (clean(body.website, 200)) return sendJson(res, 200, { ok: true });

    const name = clean(body.name, 100);
    const email = clean(body.contact, 254);
    const method = clean(body.contact_method, 20);
    const service = clean(body.service, 100);
    const budget = clean(body.budget, 60) || 'Not specified';
    const message = clean(body.message, 3000);

    if (!name || !email || !service || !message || method !== 'email') {
      return sendJson(res, 400, { error: 'Please complete the required fields and choose Email.' });
    }
    if (!EMAIL_RE.test(email)) return sendJson(res, 400, { error: 'Please enter a valid email address.' });

    // Basic per-instance throttling for valid submissions.
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const now = Date.now();
    const attempt = attempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 };
    if (attempt.resetAt <= now) { attempt.count = 0; attempt.resetAt = now + 15 * 60 * 1000; }
    if (attempt.count >= 5) return sendJson(res, 429, { error: 'Too many inquiries were sent from this connection. Please try again later.' });
    attempt.count += 1;
    attempts.set(ip, attempt);

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.CONTACT_FROM_EMAIL || 'LicenseMotion Website <inquiries@licensemotions.com>';
    if (!apiKey) return sendJson(res, 503, { error: 'Email delivery is not configured yet. Please use WhatsApp for now.' });

    const details = [
      ['Name', name],
      ['Customer email', email],
      ['Preferred reply', 'Email'],
      ['Service', service],
      ['Budget', budget],
      ['Project details', message]
    ];
    const text = details.map(([label, value]) => label + ':\n' + value).join('\n\n');
    const html = '<div style="font-family:Arial,sans-serif;line-height:1.6;color:#222">' +
      '<h2>New LicenseMotion website inquiry</h2>' +
      details.map(([label, value]) =>
        '<p><strong>' + escapeHtml(label) + '</strong><br>' +
        escapeHtml(value).replace(/\n/g, '<br>') + '</p>'
      ).join('') +
      '</div>';

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: ['info@licensemotions.com'],
        reply_to: email,
        subject: 'New LicenseMotion project inquiry',
        text,
        html
      })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('Contact email delivery failed:', response.status, result.message || 'Resend API error');
      return sendJson(res, 502, { error: 'We could not send your email right now. Please try WhatsApp or try again later.' });
    }

    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Contact inquiry failed:', error.message);
    return sendJson(res, 400, { error: 'Could not process your inquiry. Please check the fields and try again.' });
  }
};
