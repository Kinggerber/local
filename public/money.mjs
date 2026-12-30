// Игровые деньги «Большой карты» — в сумах. Внутри счёт идёт в тысячах сумов (прежняя монета = 1000 сумов), поэтому старые кошельки сохраняются.
export const group = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
export const som = (k, t = (x) => x) => `${group(k * 1000)}\u00a0${t('сум')}`;
// обменник: курс Центробанка настоящий, покупка и продажа — с небольшой разницей, у каждого банка своей (0,4–1,1 %)
export const CUR = { USD: ['🇺🇸', 'Доллар США', '$', [5, 20, 100]], EUR: ['🇪🇺', 'Евро', '€', [5, 20, 100]], RUB: ['🇷🇺', 'Российский рубль', '₽', [500, 2000, 10000]], KZT: ['🇰🇿', 'Казахстанский тенге', '₸', [1000, 10000, 50000]], GBP: ['🇬🇧', 'Фунт стерлингов', '£', [5, 20, 100]], CNY: ['🇨🇳', 'Китайский юань', '¥', [20, 100, 500]], TRY: ['🇹🇷', 'Турецкая лира', '₺', [100, 500, 2000]], AED: ['🇦🇪', 'Дирхам ОАЭ', 'AED', [20, 100, 500]] };
export const spread = (name) => { let h = 7; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 0.004 + (h % 8) / 1000; };
export const quote = (rate, name) => { const s = spread(name), k = rate > 1000 ? 10 : rate > 100 ? 1 : 0.1; return { buy: Math.floor((rate * (1 - s)) / k) * k, sell: Math.ceil((rate * (1 + s)) / k) * k }; }; // buy — банк покупает у вас, sell — продаёт вам
let R = null, at = 0, job = null;
export function loadRates() { return R && Date.now() - at < 20 * 60e3 ? Promise.resolve(R) : (job ??= fetch('/api/rates').then((r) => { if (!r.ok) throw new Error('курсы'); return r.json(); }).then((j) => { at = Date.now(); return (R = j); }).catch(() => R).finally(() => { job = null; })); }
export const rates = () => R;
