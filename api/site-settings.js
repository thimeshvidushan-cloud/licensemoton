'use strict';

const { sendJson, methodNotAllowed, readJson, requireSameOrigin } = require('../server/lib/http');
const { isAuthenticated } = require('../server/lib/auth');
const { supabaseRequest } = require('../server/lib/supabase');

const DEFAULT_SETTINGS = Object.freeze({
  preloader_enabled: true,
  preloader_interval_minutes: 1440,
  snow_enabled: true
});

function isAdminRequest(req) {
  if (req.query && req.query.admin === '1') return true;
  return typeof req.url === 'string' && /(?:\?|&)admin=1(?:&|$)/.test(req.url);
}

function isMissingSettingsTable(error) {
  return error.status === 404 || /site_settings|PGRST205|schema cache|does not exist/i.test(error.message || '');
}

function cleanSettings(row) {
  return {
    preloader_enabled: row.preloader_enabled === true,
    preloader_interval_minutes: Number.isInteger(row.preloader_interval_minutes)
      ? row.preloader_interval_minutes
      : DEFAULT_SETTINGS.preloader_interval_minutes,
    snow_enabled: row.snow_enabled === true
  };
}

function validateSettings(body) {
  if (typeof body.preloader_enabled !== 'boolean') {
    throw new Error('Loading screen setting must be on or off.');
  }
  if (typeof body.snow_enabled !== 'boolean') {
    throw new Error('Snow effect setting must be on or off.');
  }
  if (!Number.isInteger(body.preloader_interval_minutes) ||
      body.preloader_interval_minutes < 0 ||
      body.preloader_interval_minutes > 525600) {
    throw new Error('Repeat interval must be from every visit (0) up to one year.');
  }
  return {
    preloader_enabled: body.preloader_enabled,
    preloader_interval_minutes: body.preloader_interval_minutes,
    snow_enabled: body.snow_enabled
  };
}

module.exports = async function handler(req, res) {
  const admin = isAdminRequest(req);

  if (req.method === 'GET') {
    if (admin && !isAuthenticated(req)) {
      return sendJson(res, 401, { error: 'Please log in again.' });
    }
    try {
      const rows = await supabaseRequest(
        'site_settings?id=eq.1&select=preloader_enabled,preloader_interval_minutes,snow_enabled'
      );
      const settings = Array.isArray(rows) && rows.length
        ? cleanSettings(rows[0])
        : DEFAULT_SETTINGS;
      return sendJson(res, 200, { settings, configured: true });
    } catch (error) {
      console.error('Site settings read failed:', error.message);
      if (isMissingSettingsTable(error)) {
        if (admin) {
          return sendJson(res, 503, {
            error: 'The site_settings table is not set up yet. Run site_settings.sql in your Supabase SQL Editor, then refresh this page.'
          });
        }
        return sendJson(res, 200, { settings: DEFAULT_SETTINGS, configured: false });
      }
      if (admin) return sendJson(res, 503, { error: 'Website settings could not be loaded. Please refresh and try again.' });
      return sendJson(res, 503, { error: 'Website settings are temporarily unavailable.' });
    }
  }

  if (req.method !== 'PUT') return methodNotAllowed(res, ['GET', 'PUT']);
  if (!requireSameOrigin(req, res)) return;
  if (!isAuthenticated(req)) return sendJson(res, 401, { error: 'Please log in again.' });

  try {
    const body = await readJson(req);
    const settings = validateSettings(body);
    const rows = await supabaseRequest('site_settings?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id: 1,
        ...settings,
        updated_at: new Date().toISOString()
      })
    });
    const saved = Array.isArray(rows) && rows.length ? cleanSettings(rows[0]) : settings;
    return sendJson(res, 200, { ok: true, settings: saved });
  } catch (error) {
    console.error('Site settings save failed:', error.message);
    if (isMissingSettingsTable(error)) {
      return sendJson(res, 503, {
        error: 'The site_settings table is not set up yet. Run site_settings.sql in your Supabase SQL Editor, then refresh this page.'
      });
    }
    if (error.message && !error.status) return sendJson(res, 400, { error: error.message });
    return sendJson(res, 502, { error: 'Website settings could not be saved. Please try again.' });
  }
};
