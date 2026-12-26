'use strict';

const { sendJson, methodNotAllowed, readJson, requireSameOrigin } = require('../server/lib/http');
const { isAuthenticated } = require('../server/lib/auth');
const { supabaseRequest } = require('../server/lib/supabase');

const DEFAULT_ENABLED = true;

function isAdminRequest(req) {
  if (req.query && req.query.admin === '1') return true;
  return typeof req.url === 'string' && /(?:\?|&)admin=1(?:&|$)/.test(req.url);
}

function isMissingSettingsTable(error) {
  return error.status === 404 || /chatbot_settings|PGRST205|schema cache|does not exist/i.test(error.message || '');
}

module.exports = async function handler(req, res) {
  const admin = isAdminRequest(req);

  if (req.method === 'GET') {
    if (admin && !isAuthenticated(req)) return sendJson(res, 401, { error: 'Please log in again.' });
    try {
      const rows = await supabaseRequest('chatbot_settings?id=eq.1&select=enabled');
      const enabled = Array.isArray(rows) && rows.length ? rows[0].enabled === true : DEFAULT_ENABLED;
      return sendJson(res, 200, { enabled, configured: true });
    } catch (error) {
      console.error('Chatbot settings read failed:', error.message);
      if (isMissingSettingsTable(error)) {
        if (admin) return sendJson(res, 503, {
          error: 'The chatbot_settings table is not set up yet. Run chatbot_settings.sql in your Supabase SQL Editor, then refresh this page.'
        });
        return sendJson(res, 200, { enabled: DEFAULT_ENABLED, configured: false });
      }
      if (admin) return sendJson(res, 503, { error: 'Chatbot visibility could not be loaded. Please refresh and try again.' });
      return sendJson(res, 503, { error: 'Chatbot visibility is temporarily unavailable.' });
    }
  }

  if (req.method !== 'PUT') return methodNotAllowed(res, ['GET', 'PUT']);
  if (!requireSameOrigin(req, res)) return;
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Please log in again.' });

  try {
    const body = await readJson(req);
    if (!body || typeof body.enabled !== 'boolean') return sendJson(res, 400, { error: 'Chatbot visibility must be on or off.' });
    const rows = await supabaseRequest('chatbot_settings?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ id: 1, enabled: body.enabled, updated_at: new Date().toISOString() })
    });
    const saved = Array.isArray(rows) && rows.length ? rows[0].enabled === true : body.enabled;
    return sendJson(res, 200, { ok: true, enabled: saved });
  } catch (error) {
    console.error('Chatbot settings save failed:', error.message);
    if (isMissingSettingsTable(error)) return sendJson(res, 503, {
      error: 'The chatbot_settings table is not set up yet. Run chatbot_settings.sql in your Supabase SQL Editor, then refresh this page.'
    });
    return sendJson(res, 502, { error: 'Chatbot visibility could not be saved. Please try again.' });
  }
};
