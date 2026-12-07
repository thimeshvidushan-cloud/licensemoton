'use strict';

const { sendJson, methodNotAllowed, readJson, requireSameOrigin } = require('../server/lib/http');
const { isAuthenticated } = require('../server/lib/auth');
const { supabaseRequest } = require('../server/lib/supabase');

const PUBLIC_SELECT = 'id,name,message,position,company,created_at';
const LEGACY_PUBLIC_SELECT = 'id,name,message,created_at';
const ADMIN_SELECT = 'id,name,message,position,company,status,created_at';
const LEGACY_ADMIN_SELECT = 'id,name,message,status,created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const attempts = new Map();

function clean(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function isAdminRequest(req) {
  if (req.query && req.query.admin === '1') return true;
  return typeof req.url === 'string' && /(?:\?|&)admin=1(?:&|$)/.test(req.url);
}

function isMissingReviewsTable(error) {
  return error.status === 404 || /client_reviews|PGRST205|schema cache|does not exist/i.test(error.message || '');
}

function isMissingReviewerDetailsColumns(error) {
  return /PGRST204|42703|(?:position|company).*(?:column|schema cache)|(?:column|schema cache).*(?:position|company)/i.test(error.message || '');
}

function rateLimitKey(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const address = String(forwarded || req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
  return address.split(',')[0].trim().slice(0, 100) || 'unknown';
}

function checkRateLimit(req) {
  const key = rateLimitKey(req);
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  let entry = attempts.get(key);
  if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + windowMs };
  if (entry.count >= 4) return false;
  entry.count += 1;
  attempts.set(key, entry);

  if (attempts.size > 1500) {
    for (const [ip, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(ip);
    }
  }
  return true;
}

module.exports = async function handler(req, res) {
  const admin = isAdminRequest(req);

  if (req.method === 'GET') {
    if (admin && !isAuthenticated(req)) return sendJson(res, 401, { error: 'Please log in again.' });
    try {
      const params = new URLSearchParams({
        select: admin ? ADMIN_SELECT : PUBLIC_SELECT,
        order: 'created_at.desc',
        limit: admin ? '100' : '30'
      });
      if (!admin) params.set('status', 'eq.approved');
      let rows;
      try {
        rows = await supabaseRequest('client_reviews?' + params.toString());
      } catch (error) {
        // Keep existing public/admin comment reading available until the new SQL columns are added.
        if (!isMissingReviewerDetailsColumns(error)) throw error;
        params.set('select', admin ? LEGACY_ADMIN_SELECT : LEGACY_PUBLIC_SELECT);
        rows = await supabaseRequest('client_reviews?' + params.toString());
      }
      return sendJson(res, 200, Array.isArray(rows) ? rows : [], {
        'Cache-Control': admin ? 'no-store' : 'public, s-maxage=30, stale-while-revalidate=60'
      });
    } catch (error) {
      console.error('Client reviews read failed:', error.message);
      if (admin && isMissingReviewsTable(error)) {
        return sendJson(res, 503, { error: 'The client_reviews table is not set up yet. Run client_reviews.sql in your Supabase SQL Editor, then refresh this page.' });
      }
      return sendJson(res, 503, { error: 'Client comments are temporarily unavailable.' });
    }
  }

  if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) {
    return methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
  }
  if (!requireSameOrigin(req, res)) return;

  if (req.method === 'POST') {
    try {
      const body = await readJson(req);

      // Ignore automated submissions caught by the hidden honeypot field.
      if (clean(body.website, 200)) return sendJson(res, 200, { ok: true });

      const name = clean(body.name, 60);
      const message = clean(body.message, 600);
      if (name.length < 2) return sendJson(res, 400, { error: 'Please enter your name (at least 2 characters).' });
      if (message.length < 10) return sendJson(res, 400, { error: 'Please write a comment with at least 10 characters.' });
      if (!checkRateLimit(req)) return sendJson(res, 429, { error: 'Too many comments were submitted. Please try again in 15 minutes.' });

      const rows = await supabaseRequest('client_reviews', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ name, message, status: 'pending' })
      });
      return sendJson(res, 201, { ok: true, review: Array.isArray(rows) ? rows[0] : rows });
    } catch (error) {
      console.error('Client comment save failed:', error.message);
      if (isMissingReviewsTable(error)) {
        return sendJson(res, 503, { error: 'The comment service is being set up. Please try again shortly.' });
      }
      return sendJson(res, error.status === 400 ? 400 : 502, { error: 'Your comment could not be saved. Please try again later.' });
    }
  }

  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Please log in again.' });

  try {
    const body = await readJson(req);
    if (!UUID.test(String(body.id || ''))) return sendJson(res, 400, { error: 'Invalid comment ID.' });

    if (req.method === 'PATCH') {
      const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status');
      const hasPosition = Object.prototype.hasOwnProperty.call(body, 'position');
      const hasCompany = Object.prototype.hasOwnProperty.call(body, 'company');
      if (!hasStatus && !hasPosition && !hasCompany) {
        return sendJson(res, 400, { error: 'No comment details were provided.' });
      }

      const updates = {};
      if (hasStatus) {
        const status = clean(body.status, 20);
        if (!['approved', 'hidden', 'pending'].includes(status)) {
          return sendJson(res, 400, { error: 'Choose a valid comment status.' });
        }
        updates.status = status;
      }
      if (hasPosition) updates.position = clean(body.position, 80) || null;
      if (hasCompany) updates.company = clean(body.company, 120) || null;

      const params = new URLSearchParams({ id: 'eq.' + body.id, select: ADMIN_SELECT });
      const requestOptions = {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(updates)
      };
      let rows;
      try {
        rows = await supabaseRequest('client_reviews?' + params.toString(), requestOptions);
      } catch (error) {
        if (!isMissingReviewerDetailsColumns(error)) throw error;
        if (hasPosition || hasCompany) {
          return sendJson(res, 503, { error: 'Reviewer details need the database update first. Run the updated client_reviews.sql file in your Supabase SQL Editor, then refresh the admin panel.' });
        }
        params.set('select', LEGACY_ADMIN_SELECT);
        rows = await supabaseRequest('client_reviews?' + params.toString(), requestOptions);
      }
      if (!Array.isArray(rows) || !rows.length) return sendJson(res, 404, { error: 'Comment not found.' });
      return sendJson(res, 200, rows[0]);
    }

    const params = new URLSearchParams({ id: 'eq.' + body.id });
    await supabaseRequest('client_reviews?' + params.toString(), { method: 'DELETE' });
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Client comment moderation failed:', error.message);
    if (isMissingReviewsTable(error)) {
      return sendJson(res, 503, { error: 'The client_reviews table is not set up yet. Run client_reviews.sql in Supabase SQL Editor.' });
    }
    return sendJson(res, 502, { error: 'The comment could not be updated. Please refresh and try again.' });
  }
};
