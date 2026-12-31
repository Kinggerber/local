// Календарь страны: государственные праздники, хайиты по лунному календарю, православные праздники, пост Рамазан.
// d — местное время в полях UTC. Лунные даты — расчёт (Умм аль-Кура): в 2026 и 2027 годах он совпал с опубликованными датами, но точный день объявляют ближе к празднику.
const FIX = { '1-1': ['🎄', 'Новый год', 1], '1-14': ['🎖', 'День защитников Родины', 0], '3-8': ['🌷', 'Международный женский день', 1], '3-21': ['🌱', 'Навруз', 1], '5-9': ['🕯', 'День памяти и почестей', 1], '9-1': ['🇺🇿', 'День независимости', 1], '10-1': ['📚', 'День учителя и наставника', 1], '12-8': ['📜', 'День Конституции', 1], '1-7': ['⛪', 'Рождество Христово у православных', 0], '12-25': ['⛪', 'Рождество Христово у католиков', 0] };
let F = null; const DAY = 864e5, noon = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
export function lunar(d) { try { F ||= new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', timeZone: 'UTC' }); const p = Object.fromEntries(F.formatToParts(noon(d)).map((q) => [q.type, +q.value])); return p.month && p.day ? { m: p.month, d: p.day } : null; } catch { return null; } }
export function easter(y) { const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7, m = Math.floor((d + e + 114) / 31), q = ((d + e + 114) % 31) + 1; return new Date(Date.UTC(y, m - 1, q + 13, 12)); } // православная Пасха
/** праздники этого дня: [{ icon, name, off — нерабочий, kind }] */
export function holidays(d) {
  const out = [], f = FIX[`${d.getUTCMonth() + 1}-${d.getUTCDate()}`], l = lunar(d); if (f) out.push({ icon: f[0], name: f[1], off: !!f[2], kind: f[0] === '⛪' ? 'church' : 'state' });
  if (l?.m === 10 && l.d === 1) out.push({ icon: '🌙', name: 'Рамазан хайит', off: true, kind: 'mosque' }); if (l?.m === 12 && l.d === 10) out.push({ icon: '🌙', name: 'Курбан хайит', off: true, kind: 'mosque' }); if (+easter(d.getUTCFullYear()) === +noon(d)) out.push({ icon: '⛪', name: 'Пасха', off: false, kind: 'church' }); return out;
}
export const fasting = (d) => lunar(d)?.m === 9;
export function upcoming(d, n = 6) { const out = []; for (let k = 0; k < 400 && out.length < n; k++) { const q = new Date(+noon(d) + k * DAY); for (const h of holidays(q)) out.push({ ...h, date: q, in: k }); } return out; }
/** службы в церкви: [минуты от полуночи, название]. Обычный порядок, в каждом храме свой */
export function services(d) { const w = d.getUTCDay(), big = holidays(d).some((h) => h.kind === 'church'), out = []; if (w === 0 || big) out.push([540, 'Литургия']); if (w === 6) out.push([1020, 'Всенощная']); return out; }
// салют: Новый год — в полночь, Навруз и День независимости — в девять вечера
export function salute(d) { const k = `${d.getUTCMonth() + 1}-${d.getUTCDate()}`, m = d.getUTCHours() * 60 + d.getUTCMinutes(); return (k === '1-1' && m < 15) || (['3-21', '9-1'].includes(k) && m >= 1260 && m < 1275); }
