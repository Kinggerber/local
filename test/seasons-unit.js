// Праздники по датам: Пасха, календари хиджры и еврейский, общие праздники.
const S = require('../public/seasons');
const { assert } = require('./helpers');

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ids = (date, opts) => S.activeEvents(date, opts).map((e) => e.id).join(',');

// Пасха: известные даты
assert(iso(S.easterWestern(2024)) === '2024-03-31' && iso(S.easterWestern(2025)) === '2025-04-20' && iso(S.easterWestern(2026)) === '2026-04-05', 'западная Пасха 2024–2026');
assert(iso(S.easterOrthodox(2024)) === '2024-05-05' && iso(S.easterOrthodox(2025)) === '2025-04-20' && iso(S.easterOrthodox(2026)) === '2026-04-12', 'православная Пасха 2024–2026');

// общие праздники
assert(ids(new Date(2026, 11, 31)) === 'newyear' && ids(new Date(2027, 0, 5)) === 'newyear' && ids(new Date(2027, 0, 15)) === '', 'Новый год: с 20 декабря по 10 января');
assert(ids(new Date(2027, 0, 1), { seasonal: false }) === '', 'общие праздники можно выключить');
assert(ids(new Date(2026, 10, 26)) === '', 'в обычный день ничего');

// духовные только по выбору
assert(ids(new Date(2026, 1, 20)) === '' && ids(new Date(2026, 1, 20), { tradition: 'islam' }) === 'ramadan', 'Рамадан 2026 — только если выбран ислам');
assert(ids(new Date(2026, 2, 20), { tradition: 'islam' }) === 'eid_fitr', 'Ураза-байрам 2026 (20 марта)');
assert(ids(new Date(2026, 4, 27), { tradition: 'islam' }) === 'eid_adha', 'Курбан-байрам 2026 (27 мая)');
assert(ids(new Date(2026, 3, 12), { tradition: 'orthodox' }) === 'easter_orthodox' && ids(new Date(2026, 3, 12), { tradition: 'western' }) === '', 'православная Пасха 12 апреля 2026, у западной традиции её нет');
assert(ids(new Date(2027, 0, 7), { tradition: 'orthodox' }).split(',').includes('xmas_orthodox'), 'православное Рождество 7 января (вместе с Новым годом)');
assert(ids(new Date(2026, 11, 8), { tradition: 'judaism' }).includes('hanukkah'), 'Ханука 2026 (с 5 декабря)');
assert(ids(new Date(2026, 8, 12), { tradition: 'judaism' }) === 'rosh_hashanah', 'Рош ха-Шана 2026 (12 сентября)');

// предпросмотр любого праздника
for (const id of Object.keys(S.PREVIEW)) assert(S.preview(id).length === 1, `предпросмотр: ${id}`);
assert(S.preview('ramadan')[0].scene === 'mosque' && S.preview('easter_orthodox')[0].scene === 'church_orthodox', 'у духовных праздников своя сцена: мечеть, церковь');

console.log('SEASONS UNIT: все проверки пройдены');
