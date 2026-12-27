// Сообщество: правила профиля, видимость полей, аватары и премиум-значки, проверка клубов. Чистые функции.

const AVATAR_EMOJI = ['🙂', '😎', '🤖', '🦊', '🐼', '🐯', '🦉', '🐙', '🦄', '🐲', '👾', '🧠', '🚀', '⚡', '🔥', '🌟', '🎯', '🎧', '🎨', '♟️'];
const AVATAR_COLORS = {
  blue: ['#2b5cff', '#6f8dff'],
  red: ['#f2542d', '#ff9a7f'],
  violet: ['#7c3aed', '#c084fc'],
  green: ['#059669', '#34d399'],
  gold: ['#d97706', '#fbbf24'],
  pink: ['#db2777', '#f472b6'],
  night: ['#111827', '#4b5563'],
};
// Эмодзи-статус у имени, как в Telegram Premium: только Plus и Pro
const EMOJI_STATUSES = ['⭐', '💎', '👑', '🔥', '⚡', '🚀', '🎯', '🧠', '🎮', '🎨', '🎵', '📚', '💼', '🏆', '🌙', '🍀'];
const TIER_BADGE = { plus: '⭐', pro: '💎' };

// Поля профиля: максимальная длина. Все необязательны.
const FIELDS = { bio: 200, status: 60, work: 80, education: 80, profession: 60, city: 40 };
const PERSONAL = ['status', 'work', 'education', 'profession', 'city', 'interests'];
const VIS = ['everyone', 'friends', 'me'];
const DEFAULT_VIS = 'friends'; // по умолчанию личное видят только друзья

const cleanText = (v, max) => {
  const t = String(v ?? '').replace(/[\u0000-\u001F\u007F​-‏‪-‮]/g, '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : null;
};

// Проверка и очистка профиля от клиента. premium: можно ли эмодзи-статус.
function validateProfile(input, { premium = false } = {}) {
  const errors = [];
  const out = {};
  out.avatar_emoji = AVATAR_EMOJI.includes(input.avatar_emoji) ? input.avatar_emoji : '🙂';
  out.avatar_color = AVATAR_COLORS[input.avatar_color] ? input.avatar_color : 'blue';
  if (input.emoji_status && !premium) errors.push('Эмодзи-статус есть в подписке Plus и Pro');
  out.emoji_status = premium && EMOJI_STATUSES.includes(input.emoji_status) ? input.emoji_status : null;
  for (const [k, max] of Object.entries(FIELDS)) out[k] = cleanText(input[k], max);
  const interests = Array.isArray(input.interests) ? input.interests : String(input.interests || '').split(',');
  out.interests = [...new Set(interests.map((x) => cleanText(x, 24)).filter(Boolean))].slice(0, 8);
  out.visibility = {};
  for (const k of PERSONAL) out.visibility[k] = VIS.includes(input.visibility?.[k]) ? input.visibility[k] : DEFAULT_VIS;
  const hasPersonal = PERSONAL.some((k) => (k === 'interests' ? out.interests.length : out[k]));
  if (hasPersonal && input.consent !== true) errors.push('Чтобы сохранить личные данные, подтвердите согласие на их обработку');
  return { profile: out, errors, hasPersonal };
}

// Что из профиля видит смотрящий. relation: 'self' | 'friend' | 'other'
function visibleProfile(p, relation) {
  const can = (field) => relation === 'self' || (p.visibility?.[field] || DEFAULT_VIS) === 'everyone' || ((p.visibility?.[field] || DEFAULT_VIS) === 'friends' && relation === 'friend');
  const out = { avatar_emoji: p.avatar_emoji, avatar_color: p.avatar_color, emoji_status: p.emoji_status, bio: p.bio };
  for (const k of PERSONAL) if (can(k)) out[k] = p[k];
  return out;
}

const badgeFor = (tier, emojiStatus) => emojiStatus || TIER_BADGE[tier] || null;

const CLUB_KINDS = { university: 'Вузы', profession: 'Профессии', interest: 'Интересы' };
function validateClub(input) {
  const name = cleanText(input.name, 60);
  if (!name || name.length < 3) return { error: 'Название клуба: от 3 до 60 символов' };
  if (!CLUB_KINDS[input.kind]) return { error: 'Тип клуба: вуз, профессия или интерес' };
  const slugBase = name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'club';
  return {
    club: {
      name,
      kind: input.kind,
      description: cleanText(input.description, 200),
      emoji: AVATAR_EMOJI.concat(['🏛️', '🎓', '💻', '📊', '🎮', '✍️', '🎨', '📈']).includes(input.emoji) ? input.emoji : input.kind === 'university' ? '🎓' : '🏛️',
      slugBase,
    },
  };
}

module.exports = { AVATAR_EMOJI, AVATAR_COLORS, EMOJI_STATUSES, TIER_BADGE, FIELDS, PERSONAL, VIS, CLUB_KINDS, validateProfile, visibleProfile, badgeFor, validateClub };
