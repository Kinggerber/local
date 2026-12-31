// Работа на «Большой карте»: такси и доставка. Заказ → подъехать и остановиться → отвезти → оценка и монеты.
// Монеты игровые (кошелёк — в big-rules.mjs), пассажиры и заказы вымышленные, всё хранится только в этом браузере.
import { som } from './money.mjs';
export const JOBS = { taxi: { icon: '🚕', base: 40, km: 45 }, cargo: { icon: '📦', base: 30, km: 38 } };
export const UPS = { engine: { max: 3, price: [600, 1500, 3500] }, brakes: { max: 3, price: [400, 1000, 2500] }, tires: { max: 3, price: [400, 1000, 2500] } };
// оценка поездки: 5 звёзд минус штрафы, удары, резкая езда и опоздание
export const stars = (t) => Math.max(1, Math.round((5 - t.fines - t.crash - Math.min(1.5, t.harsh * 0.25) - (t.late ? 1 : 0)) * 10) / 10);
export const fare = (kind, m, st) => { const b = JOBS[kind].base + (m / 1000) * JOBS[kind].km, pay = Math.round(st < 3 ? b * 0.7 : b), tip = st >= 4.5 ? Math.round(b * 0.2) : 0; return { pay, tip, sum: pay + tip }; };

// w: { car, inCar(), rules, places(): Promise<[{title,x,z,d}]>, route(x,z,title), stopNav, mark({x,z,kind}|null), livery(on), say, t }
export function createWork(w) {
  const S = w.rules.data; S.work = { trips: 0, sum: 0, rate: 0, ...(S.work || {}) }; S.up = { engine: 0, brakes: 0, tires: 0, ...(S.up || {}) };
  let kind = null, job = null, wait = 0, stop = 0, px = null, pz = null, pv = 0, seen = 0, bumps = 0, turn = 0, busy = false;
  const t = w.t, end = (r) => r.pts[r.pts.length - 1], note = () => w.changed?.();
  function drop(msg) { job = null; stop = 0; turn++; w.mark(null); w.stopNav(); wait = 4; if (msg) w.say(t(msg)); note(); }
  async function order() {
    busy = true; const my = ++turn; try {
      const L = await w.places(), pickNear = (a, b) => { const q = L.filter((p) => p.d > a && p.d < b); return q[Math.floor(Math.random() * q.length)]; }, from = pickNear(120, 900) || pickNear(60, 1800); if (my !== turn || !kind) return;
      if (!from || L.length < 4) { w.say(t('Здесь почти нет заказов. Переезжайте в большой город: Ташкент, Самарканд, Андижан.')); wait = 40; return; }
      const r = await w.route(from.x, from.z, from.title); if (my !== turn || !kind) return; if (!r || r.dist > 4000) { w.stopNav(); wait = 1; return; }
      const e = end(r), far = L.filter((p) => { const d = Math.hypot(p.x - e[0], p.z - e[1]); return d > 700 && d < 1800 + Math.min(4200, S.work.trips * 250); }), to = far[Math.floor(Math.random() * far.length)]; if (!to) { w.stopNav(); wait = 1; return; }
      job = { stage: 'go', from, to, x: e[0], z: e[1], fines: 0, crash: 0, harsh: 0, time: 0, limit: 0, dist: 0 }; w.mark({ x: e[0], z: e[1], kind, person: kind === 'taxi' }); w.say(`${JOBS[kind].icon} ${t(kind === 'taxi' ? 'Новый заказ. Пассажир ждёт' : 'Новый заказ. Посылка ждёт')}: ${from.title}`); note();
    } finally { busy = false; }
  }
  async function load() {
    busy = true; const my = turn; try { let r = null; for (let k = 0; k < 3 && !r; k++) { w.stopNav(); r = await w.route(job.to.x, job.to.z, job.to.title); if (my !== turn || !job) return; } /* прежний путь снимаем первым: иначе его пересчёт или прибытие отменяет новый */ if (!r || r.dist < 200) return drop('Заказ отменён: туда нет дороги'); const e = end(r); Object.assign(job, { stage: 'ride', x: e[0], z: e[1], dist: r.dist, limit: Math.max(90, r.time * 2 + 45), time: 0, fines: 0, crash: 0, harsh: 0 }); w.mark({ x: e[0], z: e[1], kind, person: false }); w.say(`${t(kind === 'taxi' ? 'Пассажир сел. Едем' : 'Посылка в багажнике. Везём')}: ${job.to.title}`); note(); } finally { busy = false; }
  }
  function pay() {
    const late = job.time > job.limit, st = stars({ ...job, late }), f = fare(kind, job.dist, st), K = S.work; K.rate = (K.rate * K.trips + st) / (K.trips + 1); K.trips++; K.sum += f.sum; const up = w.grade?.() || 0; if (up) { const g = Math.round(f.sum * up); f.sum += g; K.sum += g; } if (w.rented?.()) { f.park = Math.round(f.sum * 0.2); f.sum -= f.park; K.sum -= f.park; } const last = { st, ...f, late, dist: job.dist }; job = null; stop = 0; wait = 5; w.mark(null); w.stopNav(); w.rules.earn(f.sum); api.last = last; w.say(`⭐ ${st.toFixed(1)} · +${som(f.pay, t)}${f.tip ? ` · ${t('чаевые')} +${som(f.tip, t)}` : ''}${f.park ? ` · ${t('таксопарку')} −${som(f.park, t)}` : ''}${late ? ` · ${t('опоздали')}` : ''}`); note();
  }
  const api = {
    last: null, get kind() { return kind; }, get job() { return job && { ...job }; }, get up() { return S.up; },
    line() { if (!job) return ''; if (job.stage === 'go') return t(kind === 'taxi' ? 'К пассажиру' : 'За посылкой'); const s = Math.round(job.limit - job.time), a = Math.abs(s); return `${JOBS[kind].icon} ${s < 0 ? '−' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')} · ${som(fare(kind, job.dist, 4).pay, t)}`; },
    start(k) { if (!JOBS[k] || kind === k) return false; if (!S.practice) { w.say(t('Для работы нужны права. Сдайте экзамен.')); return false; } if (w.rules.exam || w.racing?.()) return false; w.begin?.(); if (kind) api.stop(); kind = k; wait = 1; px = null; w.livery(k === 'taxi'); w.say(t('Вы на линии. Ищем заказ…')); note(); return true; },
    stop() { if (!kind) return; const had = job; kind = null; drop(had ? 'Смена закончена, заказ отменён' : 'Смена закончена'); w.livery(false); note(); },
    skip() { if (job) drop('Заказ отменён'); }, async again() { if (job) await w.route(job.x, job.z, (job.stage === 'go' ? job.from : job.to).title); },
    buy(k) { const U = UPS[k], n = S.up[k]; if (!U || n >= U.max) return false; if (!w.rules.spend(U.price[n])) { w.say(t('Не хватает денег')); return false; } S.up[k]++; w.rules.save(); w.say(t('Готово, поставили!')); return true; },
    tick(dt) {
      if (!kind) return; if (!S.practice) { w.say(t('Без прав работать нельзя')); api.stop(); return; }
      const c = w.car, d = px == null ? 0 : Math.hypot(c.x - px, c.z - pz), fines = w.rules.count, moved = d > 60; px = c.x; pz = c.z;
      if (job && moved) { seen = fines; pv = c.v; return drop('Заказ отменён: вы переместились по карте'); } // переноситься с заказом нельзя
      if (job?.stage === 'ride') { job.time += dt; if (fines > seen) job.fines += fines - seen; if (c.bumps > bumps) job.crash += c.bumps - bumps; else if (dt > 0 && Math.abs(c.v - pv) / dt > 11.5 && !(job.hold > job.time)) { job.harsh++; job.hold = job.time + 2; } }
      seen = fines; bumps = c.bumps; pv = c.v; if (busy) return;
      if (!job) { if ((wait -= dt) <= 0 && w.inCar()) { wait = 3; order().catch(() => { wait = 5; }); } return; }
      const near = Math.hypot(c.x - job.x, c.z - job.z) < 32 && Math.abs(c.v) < 0.7 && w.inCar(); stop = near ? stop + dt : 0;
      if (stop > 1.2) { stop = 0; if (job.stage === 'go') load().catch(() => drop('Заказ отменён')); else pay(); }
    },
  };
  return api;
}
