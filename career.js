// Карьера: профиль навыков (по рейтингам и работам), вакансии с порогом рейтинга, отклики. Чистые функции.
const { leagueFor } = require('./matchmaking');

const SECTIONS = { vibe_coding: 'Задачи с автотестами', free_web: 'Свободная тема (сайты)', scene_3d: '3D-сцены', creative_text: 'Творчество' };
const FORMATS = { remote: 'Удалённо', office: 'В офисе', hybrid: 'Гибрид' };
const LEAGUE_TITLE = { novice: 'Новичок', amateur: 'Любитель', pro: 'Про', master: 'Мастер' };
const STATUSES = { new: 'Новый', viewed: 'Просмотрен', invited: 'Приглашён', rejected: 'Отказ' };
const LIMITS = { jobs: { free: 1, premium: 10 }, appliesPerDay: 20 };

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const skillsOf = (x) => [...new Set((Array.isArray(x) ? x : String(x || '').split(',')).map((s) => clean(s, 30).toLowerCase()).filter((s) => s.length >= 2))].slice(0, 12);
// Контакт: https-ссылка, Telegram (@ник или t.me/…) или почта
function contactOk(c) {
  c = clean(c, 200);
  if (!c) return '';
  if (/^@[a-zA-Z0-9_]{4,32}$/.test(c)) return 'https://t.me/' + c.slice(1);
  if (/^https:\/\/[^\s<>"']+$/.test(c)) return c;
  if (/^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]{2,}$/.test(c)) return 'mailto:' + c;
  return null;
}

function validateProfile(b) {
  const contact = contactOk(b.contact);
  if (contact === null) return { error: 'Контакт: ссылка https://, @ник в Telegram или почта' };
  return { profile: { open: b.open === true, headline: clean(b.headline, 100) || null, skills: skillsOf(b.skills), city: clean(b.city, 60) || null, remote: b.remote !== false, contact: contact || null } };
}
function validateJob(b) {
  const title = clean(b.title, 100), company = clean(b.company, 80), description = clean(String(b.description || '').replace(/\r/g, ''), 3000);
  if (title.length < 3) return { error: 'Название вакансии: от 3 символов' };
  if (company.length < 2) return { error: 'Компания или проект: от 2 символов' };
  if (description.length < 20) return { error: 'Описание: от 20 символов — что делать и что предлагаете' };
  const contact = contactOk(b.contact);
  if (!contact) return { error: 'Контакт для связи: ссылка https://, @ник в Telegram или почта' };
  const section = SECTIONS[b.section] ? b.section : null;
  const min = b.min_rating ? Number(b.min_rating) : null;
  if (min !== null && !(Number.isInteger(min) && min >= 800 && min <= 3000)) return { error: 'Порог рейтинга: от 800 до 3000' };
  if (min !== null && !section) return { error: 'Выберите, в каком режиме нужен рейтинг' };
  return { job: { title, company, description, skills: skillsOf(b.skills), section, min_rating: min, format: FORMATS[b.format] ? b.format : 'remote', city: clean(b.city, 60) || null, salary: clean(b.salary, 60) || null, contact } };
}

// Профиль навыков: рейтинги по режимам → лига; подтверждения — батлы, витрина, галерея
function skillCard({ ratings = [], level = 1, title = '', achievements = 0, showcase = 0, gallery = 0 }) {
  const sections = Object.entries(SECTIONS).map(([slug, name]) => {
    const r = ratings.find((x) => x.slug === slug);
    const rating = r ? Math.round(Number(r.rating)) : null;
    return { slug, name, rating, battles: r?.battles || 0, league: rating ? LEAGUE_TITLE[leagueFor(rating).slug] : null };
  });
  const best = sections.filter((s) => s.rating).sort((a, b) => b.rating - a.rating)[0] || null;
  return { sections, best, level, title, achievements, showcase, gallery };
}

// Подходит ли вакансия: порог рейтинга в нужном режиме и пересечение навыков
function matchJob(job, { ratings = {}, skills = [] }) {
  const reasons = [];
  if (job.section && job.min_rating) {
    const r = ratings[job.section] ?? null;
    if (r === null || r < job.min_rating) return { ok: false, score: 0, reasons: [`нужен рейтинг от ${job.min_rating} в режиме «${SECTIONS[job.section]}»${r ? `, у вас ${Math.round(r)}` : ''}`] };
    reasons.push(`ваш рейтинг ${Math.round(r)} ≥ ${job.min_rating}`);
  }
  const mine = new Set(skills.map((s) => s.toLowerCase()));
  const common = (job.skills || []).filter((s) => mine.has(s));
  if (common.length) reasons.push('совпадают навыки: ' + common.join(', '));
  return { ok: true, score: common.length * 2 + (job.min_rating ? 3 : 0), reasons };
}

module.exports = { SECTIONS, FORMATS, STATUSES, LIMITS, clean, skillsOf, contactOk, validateProfile, validateJob, skillCard, matchJob };
