// Запросы для входа и сессий. Токены приходят сюда уже захешированными.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

async function createLoginToken(tokenHash, email, ttlMin) {
  await q(
    `INSERT INTO login_tokens (token_hash, email, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))`,
    [tokenHash, email, ttlMin],
  );
}

// Атомарно: токен срабатывает ровно один раз и только до истечения срока
async function consumeLoginToken(tokenHash) {
  const r = await q(
    `UPDATE login_tokens SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING email`,
    [tokenHash],
  );
  return r.rows[0]?.email || null;
}

async function createOAuthState(stateHash, codeVerifier, nonce, ttlMin) {
  await q(
    `INSERT INTO oauth_states (state_hash, code_verifier, nonce, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
    [stateHash, codeVerifier, nonce, ttlMin],
  );
}

async function consumeOAuthState(stateHash) {
  const r = await q(
    'DELETE FROM oauth_states WHERE state_hash = $1 AND expires_at > now() RETURNING code_verifier, nonce',
    [stateHash],
  );
  return r.rows[0] || null;
}

// Найти пользователя по способу входа, иначе по подтверждённому email, иначе создать.
async function findOrCreateUser({ provider, subject, email, handleHint }) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    let r = await c.query('SELECT user_id FROM auth_identities WHERE provider = $1 AND subject = $2', [provider, subject]);
    let userId = r.rows[0]?.user_id;
    let created = false;

    if (!userId && email) {
      r = await c.query('SELECT id FROM users WHERE lower(email) = lower($1)', [email]);
      userId = r.rows[0]?.id;
    }
    if (!userId) {
      const base = makeHandle(handleHint || email?.split('@')[0] || 'player');
      for (let i = 0; i < 20 && !userId; i++) {
        const handle = i === 0 ? base : `${base.slice(0, 19)}${Math.floor(1000 + Math.random() * 9000)}`;
        await c.query('SAVEPOINT h');
        try {
          r = await c.query('INSERT INTO users (handle, email) VALUES ($1, $2) RETURNING id', [handle, email]);
          userId = r.rows[0].id;
          created = true;
        } catch (e) {
          if (e.code !== '23505' || e.constraint !== 'users_handle_key') throw e; // занят handle: пробуем с суффиксом
          await c.query('ROLLBACK TO SAVEPOINT h');
        }
      }
      if (!userId) throw new Error('Не удалось подобрать имя пользователя');
    }

    await c.query(
      `INSERT INTO auth_identities (user_id, provider, subject, email) VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider, subject) DO UPDATE SET email = EXCLUDED.email`,
      [userId, provider, subject, email],
    );
    // email подтверждён этим входом: заполняем, если у пользователя его ещё нет
    if (email) {
      await c.query(
        `UPDATE users SET email = $2 WHERE id = $1 AND email IS NULL
           AND NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($2))`,
        [userId, email],
      );
    }
    await c.query('COMMIT');
    return { userId, created };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

function makeHandle(s) {
  const h = String(s).normalize('NFKC').replace(/[^\p{L}\p{N}_.-]+/gu, '').slice(0, 24);
  return h.length >= 2 ? h : `player${Math.floor(1000 + Math.random() * 9000)}`;
}

// сеанс = устройство: публичный номер (для списка устройств), способ входа, неполный IP, пройдена ли вторая ступень
async function createSession(idHash, userId, userAgent, ttlDays, meta = {}) {
  await q(
    `INSERT INTO sessions (id_hash, user_id, user_agent, expires_at, public_id, method, ip_hint, second_factor)
     VALUES ($1, $2, $3, now() + make_interval(days => $4), $5, $6, $7, $8)`,
    [idHash, userId, String(userAgent || '').slice(0, 300), ttlDays, meta.publicId, meta.method || null, meta.ipHint || null, !!meta.secondFactor],
  );
}
// текущий сеанс целиком (для правил защиты аккаунта)
async function getSession(idHash) {
  const r = (await q('SELECT user_id, public_id, created_at, second_factor FROM sessions WHERE id_hash = $1 AND expires_at > now()', [idHash])).rows[0];
  return r || null;
}

async function getSessionUser(idHash) {
  const r = await q(
    `UPDATE sessions SET last_seen_at = now()
     WHERE id_hash = $1 AND expires_at > now()
     RETURNING user_id`,
    [idHash],
  );
  if (!r.rows[0]) return null;
  return getUser(r.rows[0].user_id);
}

async function getUser(userId) {
  const r = await q(
    `SELECT u.id, u.handle, u.email, u.tier,
            coalesce(array_agg(a.provider ORDER BY a.provider) FILTER (WHERE a.provider IS NOT NULL), '{}') AS providers
     FROM users u LEFT JOIN auth_identities a ON a.user_id = u.id
     WHERE u.id = $1 GROUP BY u.id`,
    [userId],
  );
  return r.rows[0] || null;
}

async function deleteSession(idHash) {
  await q('DELETE FROM sessions WHERE id_hash = $1', [idHash]);
}

// Возвращает false, если имя занято
async function setHandle(userId, handle) {
  try {
    await q('UPDATE users SET handle = $2 WHERE id = $1', [userId, handle]);
    return true;
  } catch (e) {
    if (e.code === '23505') return false;
    throw e;
  }
}

async function cleanupExpired() {
  await q('DELETE FROM login_tokens WHERE expires_at < now() - interval \'1 day\'');
  await q('DELETE FROM oauth_states WHERE expires_at < now()');
  await q('DELETE FROM sessions WHERE expires_at < now()');
}


// ---------- коды для входа по телефону ----------
async function phoneCounts(phone, ip) {
  const r = (await pool.query(`SELECT
      count(*) FILTER (WHERE phone = $1 AND created_at > now() - interval '15 minutes')::int AS phone15,
      count(*) FILTER (WHERE phone = $1 AND created_at > now() - interval '1 day')::int AS phoneDay,
      count(*) FILTER (WHERE ip = $2 AND created_at > now() - interval '1 day')::int AS ipDay,
      count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS total
    FROM phone_codes WHERE created_at > now() - interval '1 day'`, [phone, ip])).rows[0];
  return { phone15: r.phone15, phoneDay: r.phoneday, ipDay: r.ipday, total: r.total };
}
async function createPhoneCode({ phone, codeHash, purpose, userId = null, ip, ttlMin }) {
  // новый код отменяет прежние неиспользованные: в ходу только последний
  await pool.query("UPDATE phone_codes SET used_at = now() WHERE phone = $1 AND purpose = $2 AND used_at IS NULL", [phone, purpose]);
  return (await pool.query(`INSERT INTO phone_codes (phone, code_hash, purpose, user_id, ip, expires_at) VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6)) RETURNING id`,
    [phone, codeHash, purpose, userId, ip, ttlMin])).rows[0].id;
}
const dropPhoneCode = (id) => pool.query('DELETE FROM phone_codes WHERE id = $1', [id]);
async function activePhoneCode(phone, purpose, userId = null) {
  return (await pool.query(`SELECT id, code_hash, attempts FROM phone_codes WHERE phone = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
    AND ($3::uuid IS NULL OR user_id = $3) ORDER BY created_at DESC LIMIT 1`, [phone, purpose, userId])).rows[0] || null;
}
// попытка: увеличить счётчик; при успехе — отметить использованным (атомарно, чтобы код не сработал дважды)
async function phoneAttempt(id, ok) {
  if (ok) return (await pool.query('UPDATE phone_codes SET used_at = now(), attempts = attempts + 1 WHERE id = $1 AND used_at IS NULL RETURNING id', [id])).rowCount === 1;
  await pool.query('UPDATE phone_codes SET attempts = attempts + 1 WHERE id = $1', [id]);
  return false;
}
async function phoneOwner(phone) {
  return (await pool.query("SELECT user_id FROM auth_identities WHERE provider = 'phone' AND subject = $1", [phone])).rows[0]?.user_id || null;
}
async function linkPhone(userId, phone) {
  const owner = await phoneOwner(phone);
  if (owner && owner !== userId) return { error: 'Этот номер уже привязан к другому аккаунту' };
  await pool.query("DELETE FROM auth_identities WHERE user_id = $1 AND provider = 'phone'", [userId]); // один номер на аккаунт
  await pool.query("INSERT INTO auth_identities (user_id, provider, subject) VALUES ($1, 'phone', $2) ON CONFLICT (provider, subject) DO NOTHING", [userId, phone]);
  return { ok: true };
}
async function userPhone(userId) {
  return (await pool.query("SELECT subject FROM auth_identities WHERE user_id = $1 AND provider = 'phone'", [userId])).rows[0]?.subject || null;
}
const cleanupPhoneCodes = () => pool.query("DELETE FROM phone_codes WHERE created_at < now() - interval '2 days'");

// Удаление аккаунта. Личное (профиль, посты, фото, близкие, интересы, сообщения, вход) удаляется каскадом.
// История батлов остаётся у соперников: место игрока занимает безымянная запись «удалённый-…»,
// текст его промптов стирается. Комментарии удаляются, а не обезличиваются.
async function deleteAccount(userId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const ghost = (await c.query(`INSERT INTO users (handle) VALUES ('удалённый-' || substr(md5(random()::text), 1, 6)) RETURNING id`)).rows[0].id;
    await c.query('UPDATE battle_participants SET user_id = $2 WHERE user_id = $1', [userId, ghost]);
    await c.query(`UPDATE prompts SET author_id = $2, body = '(удалено автором)', embedding = NULL, visibility = 'private' WHERE author_id = $1`, [userId, ghost]);
    await c.query('UPDATE votes SET voter_id = $2 WHERE voter_id = $1', [userId, ghost]);
    await c.query('UPDATE challenges SET created_by = NULL WHERE created_by = $1', [userId]);
    await c.query('DELETE FROM post_comments WHERE user_id = $1', [userId]);
    await c.query('DELETE FROM video_comments WHERE user_id = $1', [userId]);
    // мессенджер: свои сообщения стираются и в чужих чатах (остаётся «сообщение удалено»), свои фото — удаляются
    await c.query(`DELETE FROM conversations WHERE created_by = $1 AND kind = 'archive'`, [userId]); // перенесённые чаты — целиком
    await c.query(`UPDATE messages SET text = '', enc = NULL, file_id = NULL, deleted_at = coalesce(deleted_at, now()) WHERE sender_id = $1 AND kind = 'text'`, [userId]);
    await c.query('DELETE FROM msg_files WHERE owner_id = $1', [userId]);
    // каналы: свои комментарии стираются (ответы других остаются); свой канал переходит к самому давнему админу, без админов — удаляется
    await c.query(`UPDATE channel_comments SET text = '', deleted_at = coalesce(deleted_at, now()) WHERE author_id = $1`, [userId]);
    for (const ch of (await c.query('SELECT id FROM channels WHERE owner_id = $1', [userId])).rows) {
      const heir = (await c.query(`SELECT user_id FROM channel_members WHERE channel_id = $1 AND role = 'admin' ORDER BY joined_at LIMIT 1`, [ch.id])).rows[0];
      if (heir) { await c.query('UPDATE channels SET owner_id = $2 WHERE id = $1', [ch.id, heir.user_id]); await c.query(`UPDATE channel_members SET role = 'owner' WHERE channel_id = $1 AND user_id = $2`, [ch.id, heir.user_id]); }
      else await c.query('DELETE FROM channels WHERE id = $1', [ch.id]);
    }
    const r = await c.query('DELETE FROM users WHERE id = $1', [userId]);
    await c.query('COMMIT');
    return r.rowCount === 1;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

module.exports = { getSession,
  deleteAccount, phoneCounts, createPhoneCode, dropPhoneCode, activePhoneCode, phoneAttempt, phoneOwner, linkPhone, userPhone, cleanupPhoneCodes,
  createLoginToken, consumeLoginToken, createOAuthState, consumeOAuthState, findOrCreateUser,
  createSession, getSessionUser, getUser, deleteSession, setHandle, cleanupExpired,
};
