// Подбор соперника и задачи. Чистая логика: время, рейтинги и задачи приходят снаружи,
// поэтому всё проверяется в test/matchmaking-unit.js на поддельных часах.

const CFG = {
  baseWindow: 100, // стартовый диапазон рейтинга, ±
  growPerSec: 10, // на сколько расширяется диапазон за секунду ожидания
  anyoneAfterSec: 30, // после этого подходит любой соперник
  newbieBattles: 5, // меньше стольких батлов = новичок
  newbieOnlySec: 30, // столько секунд новичок играет только с новичками
  rematchAfterSec: 20, // повтор с прошлым соперником только после такого ожидания
};

// Лиги совпадают с таблицей leagues; сложность задач по лиге
const LEAGUES = [
  { slug: 'novice', min: 0, max: 1300, difficulty: [1] },
  { slug: 'amateur', min: 1300, max: 1500, difficulty: [1, 2] },
  { slug: 'pro', min: 1500, max: 1700, difficulty: [2, 3] },
  { slug: 'master', min: 1700, max: Infinity, difficulty: [3] },
];
const leagueFor = (rating) => LEAGUES.find((l) => rating >= l.min && rating < l.max) || LEAGUES[0];

function windowFor(entry, now) {
  const waited = (now - entry.joinedAt) / 1000;
  if (waited >= CFG.anyoneAfterSec) return Infinity;
  return CFG.baseWindow + CFG.growPerSec * waited;
}

const isNewbie = (e) => e.battlesPlayed < CFG.newbieBattles;

function compatible(a, b, now) {
  if (a.userId === b.userId) return false;
  if ((a.mode || 'tests') !== (b.mode || 'tests')) return false; // задачи с тестами и свободная тема не смешиваются
  const waitA = (now - a.joinedAt) / 1000;
  const waitB = (now - b.joinedAt) / 1000;
  // новичок сначала играет только с новичками; опытный с новичком только когда новичок подождал
  if (isNewbie(a) !== isNewbie(b)) {
    const newbieWait = isNewbie(a) ? waitA : waitB;
    if (newbieWait < CFG.newbieOnlySec) return false;
  }
  // не сводим тех же двоих подряд, пока оба не подождали
  if ((a.lastOpponent === b.userId || b.lastOpponent === a.userId) && Math.min(waitA, waitB) < CFG.rematchAfterSec) return false;
  // диапазон берём меньший из двух: оба должны быть согласны на разницу
  return Math.abs(a.rating - b.rating) <= Math.min(windowFor(a, now), windowFor(b, now));
}

class Matchmaker {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.queue = new Map(); // userId -> entry
    this.lastOpponent = new Map(); // userId -> userId
  }

  // entry: { userId, handle, rating, battlesPlayed, model, ... }. Повторная постановка обновляет запись.
  enqueue(entry) {
    const prev = this.queue.get(entry.userId);
    this.queue.set(entry.userId, {
      ...entry,
      // при возврате в очередь (соперник отвалился) время ожидания сохраняется
      joinedAt: prev ? prev.joinedAt : entry.joinedAt ?? this.now(),
      lastOpponent: this.lastOpponent.get(entry.userId) || null,
    });
  }

  remove(userId) {
    return this.queue.delete(userId);
  }

  has(userId) {
    return this.queue.has(userId);
  }

  // Собирает пары. Дольше всех ждущий выбирает первым, берётся ближайший по рейтингу.
  tick() {
    const now = this.now();
    const waiting = [...this.queue.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const taken = new Set();
    const pairs = [];
    for (const a of waiting) {
      if (taken.has(a.userId)) continue;
      let best = null;
      for (const b of waiting) {
        if (b === a || taken.has(b.userId) || !compatible(a, b, now)) continue;
        if (!best || Math.abs(a.rating - b.rating) < Math.abs(a.rating - best.rating)) best = b;
      }
      if (!best) continue;
      taken.add(a.userId).add(best.userId);
      this.queue.delete(a.userId);
      this.queue.delete(best.userId);
      this.lastOpponent.set(a.userId, best.userId).set(best.userId, a.userId);
      pairs.push([a, best]);
    }
    return pairs;
  }

  status(userId) {
    const e = this.queue.get(userId);
    if (!e) return null;
    const now = this.now();
    const w = windowFor(e, now);
    return {
      waitedSec: Math.floor((now - e.joinedAt) / 1000),
      window: Number.isFinite(w) ? Math.round(w) : null, // null = подходит любой рейтинг
      queueSize: this.queue.size,
    };
  }
}

// Задача для пары: сложность по лиге среднего рейтинга, сначала те, что оба ещё не решали.
// challenges: [{ id, difficulty }], played: Set(challenge id), random: () => [0,1)
function pickChallenge(challenges, avgRating, played, random = Math.random) {
  const allowed = leagueFor(avgRating).difficulty;
  const byLevel = challenges.filter((c) => allowed.includes(c.difficulty));
  const pool = byLevel.length ? byLevel : challenges;
  const fresh = pool.filter((c) => !played.has(c.id));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(random() * from.length)];
}

module.exports = { Matchmaker, pickChallenge, leagueFor, CFG, LEAGUES };
