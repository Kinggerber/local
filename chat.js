// Текстовый чат: проверка и очистка сообщения, фильтр мата, лимит частоты. Чистые функции.

const MAX_LEN = 300;

// Корни самых частых ругательств: слово целиком заменяется звёздочками.
// Список намеренно короткий и консервативный; расширяется по жалобам.
const BAD_ROOTS = ['хуй', 'хуе', 'хуё', 'хуя', 'пизд', 'ебат', 'ебан', 'ебал', 'ебл', 'бляд', 'блят', 'сука', 'суки', 'мудак', 'мудил', 'пидор', 'пидар', 'гандон', 'шлюх'];
const WORD = /[\p{L}\p{N}]+/gu;

function censor(text) {
  return text.replace(WORD, (w) => (BAD_ROOTS.some((r) => w.toLowerCase().includes(r)) ? '*'.repeat(w.length) : w));
}

// Текст как есть, но без управляющих символов и лишних пробелов. HTML не нужен: клиент выводит только текст.
function clean(raw) {
  const text = String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return { error: 'Пустое сообщение' };
  if (text.length > MAX_LEN) return { error: `Сообщение длиннее ${MAX_LEN} символов` };
  return { text: censor(text) };
}

// Не чаще 1 сообщения в 1,5 секунды и 10 в минуту на пользователя
function createLimiter({ gapMs = 1500, perMinute = 10, now = () => Date.now() } = {}) {
  const seen = new Map();
  return (userId) => {
    const t = now();
    const list = (seen.get(userId) || []).filter((x) => t - x < 60_000);
    if (list.length && t - list[list.length - 1] < gapMs) return 'Не так быстро';
    if (list.length >= perMinute) return 'Слишком много сообщений, подождите минуту';
    list.push(t);
    seen.set(userId, list);
    return null;
  };
}

module.exports = { clean, censor, createLimiter, MAX_LEN };
