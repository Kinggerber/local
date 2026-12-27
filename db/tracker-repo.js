// Бег, авто и события в БД. Всё личное (пробежки, машины) доступно только владельцу.
const { pool } = require('./pool');
const T = require('../tracker');

const q = (text, params) => pool.query(text, params);
const n = (x) => (x === null || x === undefined ? x : Number(x));

// ---------- бег ----------
async function running(userId, now = new Date()) {
  const runs = (await q(`SELECT r.id, to_char(r.date, 'YYYY-MM-DD') AS date, r.distance_km, r.duration_sec, r.note, r.source, s.name AS shoe
    FROM runs r LEFT JOIN shoes s ON s.id = r.shoe_id WHERE r.user_id = $1 ORDER BY r.date DESC, r.created_at DESC LIMIT 400`, [userId])).rows
    .map((r) => ({ ...r, distance_km: n(r.distance_km), pace: T.pace(r.duration_sec, n(r.distance_km)) }));
  const shoes = (await q(`SELECT s.id, s.name, s.limit_km, s.retired, coalesce(sum(r.distance_km), 0) AS used_km
    FROM shoes s LEFT JOIN runs r ON r.shoe_id = s.id WHERE s.user_id = $1 GROUP BY s.id ORDER BY s.retired, s.created_at`, [userId])).rows
    .map((s) => ({ ...s, used_km: n(s.used_km), status: T.shoeStatus(s) }));
  const steps = (await q(`SELECT to_char(day, 'YYYY-MM-DD') AS day, steps FROM steps WHERE user_id = $1 AND day > current_date - 14 ORDER BY day DESC`, [userId])).rows;
  const goal = n((await q('SELECT weekly_km FROM run_goals WHERE user_id = $1', [userId])).rows[0]?.weekly_km) || null;
  const weeks = T.weeklyKm(runs, now);
  const weekKm = weeks[weeks.length - 1].km;
  const month = now.toISOString().slice(0, 7);
  const monthRuns = runs.filter((r) => r.date.startsWith(month));
  const monthKm = Math.round(monthRuns.reduce((a, r) => a + r.distance_km, 0) * 10) / 10;
  const monthSec = monthRuns.reduce((a, r) => a + r.duration_sec, 0);
  return { runs: runs.slice(0, 30), shoes, steps, goal, weeks, weekKm, monthKm, monthPace: T.pace(monthSec, monthKm), tips: T.runTips({ last: runs[0], weekKm, goalKm: goal }) };
}
async function addRun(userId, run) {
  if (run.shoe_id) {
    const own = (await q('SELECT 1 FROM shoes WHERE id = $1 AND user_id = $2', [run.shoe_id, userId])).rowCount;
    if (!own) run.shoe_id = null;
  }
  await q('INSERT INTO runs (user_id, date, distance_km, duration_sec, shoe_id, note, source) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [userId, run.date, run.distance_km, run.duration_sec, run.shoe_id, run.note, run.source]);
}
const delRun = (userId, id) => q('DELETE FROM runs WHERE id = $1 AND user_id = $2', [id, userId]);
async function addShoe(userId, name, limitKm, max) {
  const c = (await q('SELECT count(*)::int AS c FROM shoes WHERE user_id = $1 AND NOT retired', [userId])).rows[0].c;
  if (c >= max) return { error: `Активных пар кроссовок не больше ${max}. Отправьте старую на покой или оформите Plus или Pro.` };
  await q('INSERT INTO shoes (user_id, name, limit_km) VALUES ($1, $2, $3)', [userId, name, limitKm]);
  return { ok: true };
}
const retireShoe = (userId, id) => q('UPDATE shoes SET retired = TRUE WHERE id = $1 AND user_id = $2', [id, userId]);
const setSteps = (userId, d, steps) => q(`INSERT INTO steps (user_id, day, steps) VALUES ($1, $2, $3) ON CONFLICT (user_id, day) DO UPDATE SET steps = EXCLUDED.steps`, [userId, d, steps]);
const setGoal = (userId, km) => q(`INSERT INTO run_goals (user_id, weekly_km) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET weekly_km = EXCLUDED.weekly_km`, [userId, km]);

// ---------- авто ----------
async function garage(userId, now = new Date()) {
  const cars = (await q('SELECT id, name, fuel, year, odometer FROM cars WHERE user_id = $1 ORDER BY created_at', [userId])).rows;
  for (const c of cars) {
    const fills = (await q(`SELECT id, to_char(date, 'YYYY-MM-DD') AS date, odometer, amount, cost, full_tank AS full, station FROM car_fills WHERE car_id = $1 ORDER BY odometer DESC`, [c.id])).rows
      .map((f) => ({ ...f, amount: n(f.amount), cost: n(f.cost) }));
    c.odometer = Math.max(c.odometer, ...fills.map((f) => f.odometer));
    c.unit = T.unitOf(c.fuel);
    c.fuelTitle = T.FUELS[c.fuel];
    c.fills = fills.slice(0, 20);
    c.stats = { ...T.consumption(fills), month: T.monthlySpend(fills, now) };
    c.services = (await q(`SELECT id, title, every_km, every_months, last_km, to_char(last_date, 'YYYY-MM-DD') AS last_date FROM car_services WHERE car_id = $1 ORDER BY title`, [c.id])).rows
      .map((s) => ({ ...s, due: T.serviceDue(s, c.odometer, now) }));
  }
  return cars;
}
async function addCar(userId, car, max) {
  const c = (await q('SELECT count(*)::int AS c FROM cars WHERE user_id = $1', [userId])).rows[0].c;
  if (c >= max) return { error: `Машин не больше ${max}. В Plus и Pro — до 5.` };
  const id = (await q('INSERT INTO cars (user_id, name, fuel, year, odometer) VALUES ($1, $2, $3, $4, $5) RETURNING id', [userId, car.name, car.fuel, car.year, car.odometer])).rows[0].id;
  return { id };
}
const ownCar = async (userId, carId) => /^[0-9a-f-]{36}$/.test(String(carId)) && (await q('SELECT 1 FROM cars WHERE id = $1 AND user_id = $2', [carId, userId])).rowCount === 1;
const delCar = (userId, id) => q('DELETE FROM cars WHERE id = $1 AND user_id = $2', [id, userId]);
const addFill = (carId, f) => q('INSERT INTO car_fills (car_id, date, odometer, amount, cost, full_tank, station) VALUES ($1, $2, $3, $4, $5, $6, $7)', [carId, f.date, f.odometer, f.amount, f.cost, f.full, f.station]);
const addService = (carId, s) => q('INSERT INTO car_services (car_id, title, every_km, every_months, last_km, last_date) VALUES ($1, $2, $3, $4, $5, $6)', [carId, s.title, s.every_km, s.every_months, s.last_km, s.last_date]);
// «Сделано сейчас»: обновить последний пробег и дату
async function serviceDone(userId, serviceId, odometer) {
  const r = await q(`UPDATE car_services s SET last_km = $3, last_date = current_date FROM cars c
    WHERE s.id = $1 AND s.car_id = c.id AND c.user_id = $2`, [serviceId, userId, odometer]);
  return r.rowCount === 1;
}

// ---------- события ----------
const EVENT_SELECT = `SELECT e.id, e.title, e.topic, e.starts_at, e.place, e.city, e.description, e.link,
    u.handle AS author, c.slug AS club_slug, c.name AS club_name,
    (SELECT count(*)::int FROM event_rsvps r WHERE r.event_id = e.id) AS going,
    EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = $1) AS me_going,
    e.author_id = $1 AS mine
  FROM events e LEFT JOIN users u ON u.id = e.author_id LEFT JOIN clubs c ON c.id = e.club_id
  WHERE (e.club_id IS NULL OR EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = e.club_id AND m.user_id = $1))`;
async function listEvents(viewerId, { topic = null, city = null, going = false, limit = 50 } = {}) {
  return (await q(`${EVENT_SELECT} AND e.starts_at > now() - interval '3 hours'
    AND ($2::text IS NULL OR e.topic = $2) AND ($3::text IS NULL OR lower(e.city) = lower($3))
    AND (NOT $4 OR EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = $1))
    ORDER BY e.starts_at LIMIT $5`, [viewerId, topic, city, going, limit])).rows;
}
async function createEvent(userId, ev, max) {
  const c = (await q('SELECT count(*)::int AS c FROM events WHERE author_id = $1 AND starts_at > now()', [userId])).rows[0].c;
  if (c >= max) return { error: `Предстоящих событий от вас не больше ${max}. В Plus и Pro — до 20.` };
  let clubId = null;
  if (ev.club_slug) {
    const club = (await q('SELECT c.id FROM clubs c JOIN club_members m ON m.club_id = c.id AND m.user_id = $2 WHERE c.slug = $1', [ev.club_slug, userId])).rows[0];
    if (!club) return { error: 'Событие клуба может создать только его участник' };
    clubId = club.id;
  }
  const id = (await q(`INSERT INTO events (author_id, club_id, title, topic, starts_at, place, city, description, link) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [userId, clubId, ev.title, ev.topic, ev.starts_at, ev.place, ev.city, ev.description, ev.link])).rows[0].id;
  await q('INSERT INTO event_rsvps (event_id, user_id) VALUES ($1, $2)', [id, userId]); // автор идёт сам
  return { id };
}
async function rsvp(userId, eventId, going) {
  if (!/^[0-9a-f-]{36}$/.test(String(eventId))) return false;
  const visible = (await q(`${EVENT_SELECT} AND e.id = $2`, [userId, eventId])).rowCount;
  if (!visible) return false;
  if (going) await q('INSERT INTO event_rsvps (event_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [eventId, userId]);
  else await q('DELETE FROM event_rsvps WHERE event_id = $1 AND user_id = $2', [eventId, userId]);
  return true;
}
const deleteEvent = async (userId, id) => /^[0-9a-f-]{36}$/.test(String(id)) && (await q('DELETE FROM events WHERE id = $1 AND author_id = $2', [id, userId])).rowCount === 1;

module.exports = { running, addRun, delRun, addShoe, retireShoe, setSteps, setGoal, garage, addCar, ownCar, delCar, addFill, addService, serviceDone, listEvents, createEvent, rsvp, deleteEvent };
