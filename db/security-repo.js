// Защита аккаунта в БД: сеансы-устройства, журнал входов, двухфакторная защита, вход в ожидании второй ступени.
const crypto = require('node:crypto');
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

// ключ шифрования TOTP: из SECURITY_KEY (base64, 32 байта) или создаётся один раз и хранится в app_secrets
let keyCache = null;
async function key() {
  if (keyCache) return keyCache;
  if (process.env.SECURITY_KEY) { const k = Buffer.from(process.env.SECURITY_KEY, 'base64'); if (k.length === 32) return (keyCache = k); }
  let v = (await q("SELECT value FROM app_secrets WHERE key = 'security_key'")).rows[0]?.value;
  if (!v) {
    await q("INSERT INTO app_secrets (key, value) VALUES ('security_key', $1) ON CONFLICT (key) DO NOTHING", [crypto.randomBytes(32).toString('base64')]);
    v = (await q("SELECT value FROM app_secrets WHERE key = 'security_key'")).rows[0].value;
  }
  return (keyCache = Buffer.from(v, 'base64'));
}

// ---------- сеансы ----------
async function sessions(userId) {
  return (await q(`SELECT public_id, user_agent, method, ip_hint, second_factor, created_at, last_seen_at FROM sessions
    WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen_at DESC`, [userId])).rows;
}
async function endSessions(userId, publicIds) {
  return (await q('DELETE FROM sessions WHERE user_id = $1 AND public_id = ANY($2::text[]) RETURNING public_id', [userId, publicIds])).rows.map((r) => r.public_id);
}
async function endOthers(userId, keepPublicId) {
  return (await q('DELETE FROM sessions WHERE user_id = $1 AND public_id <> $2 RETURNING public_id', [userId, keepPublicId])).rows.map((r) => r.public_id);
}

// ---------- журнал ----------
const logEvent = (userId, kind, { method = null, device = null, ipHint = null } = {}) =>
  q('INSERT INTO login_events (user_id, kind, method, device, ip_hint) VALUES ($1, $2, $3, $4, $5)', [userId, kind, method, device, ipHint]);
async function events(userId, limit = 50) {
  return (await q('SELECT kind, method, device, ip_hint, at FROM login_events WHERE user_id = $1 ORDER BY id DESC LIMIT $2', [userId, limit])).rows;
}

// ---------- двухфакторная защита ----------
async function twoFactor(userId) { return (await q('SELECT secret_enc, enabled, last_step, recovery, enabled_at FROM user_2fa WHERE user_id = $1', [userId])).rows[0] || null; }
const saveSecret = (userId, secretEnc) => q(`INSERT INTO user_2fa (user_id, secret_enc) VALUES ($1, $2)
  ON CONFLICT (user_id) DO UPDATE SET secret_enc = EXCLUDED.secret_enc, enabled = false, last_step = 0, recovery = '[]'::jsonb, enabled_at = NULL
  WHERE user_2fa.enabled = false`, [userId, secretEnc]);
const enable = (userId, step, recoveryHashes) => q("UPDATE user_2fa SET enabled = true, last_step = $2, recovery = $3, enabled_at = now() WHERE user_id = $1", [userId, step, JSON.stringify(recoveryHashes)]);
const useStep = async (userId, step) => (await q('UPDATE user_2fa SET last_step = $2 WHERE user_id = $1 AND last_step < $2', [userId, step])).rowCount > 0;
// код восстановления — одноразовый: удаляется из списка атомарно
async function useRecovery(userId, hash) {
  return (await q(`UPDATE user_2fa SET recovery = recovery - $2 WHERE user_id = $1 AND enabled AND recovery ? $2`, [userId, hash])).rowCount > 0;
}
const setRecovery = (userId, hashes) => q('UPDATE user_2fa SET recovery = $2 WHERE user_id = $1', [userId, JSON.stringify(hashes)]);
const markSecondFactor = (publicId) => q('UPDATE sessions SET second_factor = true WHERE public_id = $1', [publicId]);
const disable = (userId) => q('DELETE FROM user_2fa WHERE user_id = $1', [userId]);

// ---------- вход, ждущий второй ступени ----------
const createPending = (hash, userId, method, ua, ipHint) => q(`INSERT INTO pending_2fa (token_hash, user_id, method, user_agent, ip_hint, expires_at)
  VALUES ($1, $2, $3, $4, $5, now() + interval '10 minutes')`, [hash, userId, method, String(ua || '').slice(0, 300), ipHint]);
async function pending(hash) { return (await q('SELECT user_id, method, user_agent, ip_hint, attempts FROM pending_2fa WHERE token_hash = $1 AND expires_at > now()', [hash])).rows[0] || null; }
const pendingAttempt = (hash) => q('UPDATE pending_2fa SET attempts = attempts + 1 WHERE token_hash = $1', [hash]);
const dropPending = (hash) => q('DELETE FROM pending_2fa WHERE token_hash = $1', [hash]);

module.exports = { key, sessions, endSessions, endOthers, logEvent, events, twoFactor, saveSecret, enable, useStep, useRecovery, setRecovery, disable, markSecondFactor, createPending, pending, pendingAttempt, dropPending };
