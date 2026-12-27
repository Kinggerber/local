// Карьера в БД: профиль навыков, вакансии, отклики. Контакт кандидата видит только тот, кому он откликнулся.
const { pool } = require('./pool');
const P = require('../progression');

const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

// Всё для профиля навыков одним запросом на человека
async function skillData(userId) {
  const u = (await q('SELECT id, handle, xp FROM users WHERE id = $1', [userId])).rows[0];
  if (!u) return null;
  const ratings = (await q(`SELECT s.slug, ur.rating,
      (SELECT count(*)::int FROM battle_participants bp JOIN battles b ON b.id = bp.battle_id WHERE bp.user_id = $1 AND b.section_id = s.id AND b.status = 'finished') AS battles
    FROM user_ratings ur JOIN sections s ON s.id = ur.section_id WHERE ur.user_id = $1`, [userId])).rows;
  const counts = (await q(`SELECT (SELECT count(*)::int FROM user_achievements WHERE user_id = $1) AS achievements,
      (SELECT count(*)::int FROM showcase_candidates sc WHERE sc.user_id = $1 AND sc.status = 'published') AS showcase,
      (SELECT count(*)::int FROM gallery g WHERE g.user_id = $1 AND NOT g.hidden) AS gallery`, [userId])).rows[0];
  const level = P.levelFor(u.xp || 0);
  const prof = (await q('SELECT open, headline, skills, city, remote, contact FROM career_profiles WHERE user_id = $1', [userId])).rows[0] || { open: false, headline: null, skills: [], city: null, remote: true, contact: null };
  return { handle: u.handle, ratings, level, title: P.titleFor(level), ...counts, profile: prof };
}
const saveProfile = (userId, p) => q(`INSERT INTO career_profiles (user_id, open, headline, skills, city, remote, contact) VALUES ($1, $2, $3, $4, $5, $6, $7)
  ON CONFLICT (user_id) DO UPDATE SET open = EXCLUDED.open, headline = EXCLUDED.headline, skills = EXCLUDED.skills, city = EXCLUDED.city, remote = EXCLUDED.remote, contact = EXCLUDED.contact, updated_at = now()`,
  [userId, p.open, p.headline, p.skills, p.city, p.remote, p.contact]);
const userIdByHandle = async (h) => (await q('SELECT id FROM users WHERE lower(handle) = lower($1)', [String(h || '').slice(0, 40)])).rows[0]?.id || null;

const JOB = `SELECT j.id, j.company, j.title, j.description, j.skills, j.section, j.min_rating, j.format, j.city, j.salary, j.status, j.created_at, j.expires_at,
    u.handle AS owner, j.owner_id = $1 AS mine,
    (SELECT count(*)::int FROM job_applications a WHERE a.job_id = j.id) AS applicants,
    (SELECT a.status FROM job_applications a WHERE a.job_id = j.id AND a.user_id = $1) AS my_status
  FROM jobs j JOIN users u ON u.id = j.owner_id`;
async function openJobs(viewerId) {
  return (await q(`${JOB} WHERE j.status = 'open' AND j.expires_at > now() ORDER BY j.created_at DESC LIMIT 200`, [viewerId])).rows;
}
async function myJobs(userId) { return (await q(`${JOB} WHERE j.owner_id = $1 AND j.status <> 'hidden' ORDER BY j.created_at DESC`, [userId])).rows; }
async function job(viewerId, id) { return isId(id) ? (await q(`${JOB} WHERE j.id = $2`, [viewerId, id])).rows[0] || null : null; }
const openCount = async (userId) => (await q("SELECT count(*)::int AS n FROM jobs WHERE owner_id = $1 AND status = 'open' AND expires_at > now()", [userId])).rows[0].n;
async function createJob(userId, j) {
  return (await q(`INSERT INTO jobs (owner_id, company, title, description, skills, section, min_rating, format, city, salary, contact) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [userId, j.company, j.title, j.description, j.skills, j.section, j.min_rating, j.format, j.city, j.salary, j.contact])).rows[0].id;
}
const setJobStatus = async (userId, id, status) => isId(id) && (await q('UPDATE jobs SET status = $3 WHERE id = $1 AND owner_id = $2', [id, userId, status])).rowCount === 1;
const moderateJob = (id) => isId(id) && q("UPDATE jobs SET status = 'hidden' WHERE id = $1", [id]);
const appliesToday = async (userId) => (await q("SELECT count(*)::int AS n FROM job_applications WHERE user_id = $1 AND created_at > now() - interval '1 day'", [userId])).rows[0].n;
async function apply(userId, jobId, message) {
  const r = await q(`INSERT INTO job_applications (job_id, user_id, message) SELECT id, $2, $3 FROM jobs WHERE id = $1 AND status = 'open' AND expires_at > now() AND owner_id <> $2
    ON CONFLICT (job_id, user_id) DO NOTHING RETURNING id`, [jobId, userId, message]);
  return r.rowCount === 1;
}
// Отклики на вакансию: только владельцу; контакт кандидата — здесь (он сам откликнулся)
async function applicants(ownerId, jobId) {
  if (!isId(jobId)) return null;
  const own = (await q('SELECT 1 FROM jobs WHERE id = $1 AND owner_id = $2', [jobId, ownerId])).rowCount;
  if (!own) return null;
  await q("UPDATE job_applications SET status = 'viewed' WHERE job_id = $1 AND status = 'new'", [jobId]);
  return (await q(`SELECT a.id, a.message, a.status, a.created_at, u.id AS user_id, u.handle, cp.headline, cp.skills, cp.contact
    FROM job_applications a JOIN users u ON u.id = a.user_id LEFT JOIN career_profiles cp ON cp.user_id = u.id WHERE a.job_id = $1 ORDER BY a.created_at`, [jobId])).rows;
}
async function setAppStatus(ownerId, appId, status) {
  if (!isId(appId)) return false;
  return (await q(`UPDATE job_applications a SET status = $3 FROM jobs j WHERE a.id = $1 AND j.id = a.job_id AND j.owner_id = $2 RETURNING a.user_id`, [appId, ownerId, status])).rows[0]?.user_id || false;
}
async function myApplications(userId) {
  return (await q(`SELECT a.id, a.status, a.created_at, j.id AS job_id, j.title, j.company, j.status AS job_status
    FROM job_applications a JOIN jobs j ON j.id = a.job_id WHERE a.user_id = $1 ORDER BY a.created_at DESC`, [userId])).rows;
}
// Кандидаты, открытые к предложениям (без контактов)
async function candidates(section, minRating) {
  return (await q(`SELECT u.handle, cp.headline, cp.skills, cp.city, cp.remote, ur.rating
    FROM career_profiles cp JOIN users u ON u.id = cp.user_id
    LEFT JOIN user_ratings ur ON ur.user_id = u.id AND ur.section_id = (SELECT id FROM sections WHERE slug = $1)
    WHERE cp.open AND ($2::int IS NULL OR coalesce(ur.rating, 0) >= $2) ORDER BY ur.rating DESC NULLS LAST, cp.updated_at DESC LIMIT 50`, [section || 'vibe_coding', minRating])).rows;
}

module.exports = { skillData, saveProfile, userIdByHandle, openJobs, myJobs, job, openCount, createJob, setJobStatus, moderateJob, appliesToday, apply, applicants, setAppStatus, myApplications, candidates };
