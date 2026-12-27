// «Команда»: проверка команд и рабочих статусов. Чистые функции.
const STATUSES = {
  available: { icon: '🟢', title: 'На связи' }, focus: { icon: '💻', title: 'Работаю, без отвлечений' }, meeting: { icon: '📞', title: 'На созвоне' },
  break: { icon: '☕', title: 'Перерыв' }, dnd: { icon: '🌙', title: 'Не беспокоить' }, away: { icon: '🚶', title: 'Отошёл' },
};
const EMOJI = ['💼', '🏢', '🚀', '💻', '🎨', '📈', '🛠️', '🧪', '📚', '🏥', '🏪', '🎓', '⚽', '🎬', '🌱', '🤝'];
const LIMITS = { teams: { free: 5, premium: 20 }, members: { free: 15, premium: 100 }, voice: 12 };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
function validateTeam(b) {
  const name = clean(b.name, 60);
  if (name.length < 2) return { error: 'Название команды: от 2 до 60 символов' };
  return { team: { name, emoji: EMOJI.includes(b.emoji) ? b.emoji : '💼' } };
}
// статус: до какого времени — не дальше суток; часовой пояс — только вида «Asia/Tashkent»
function validateStatus(b, now = Date.now()) {
  if (!STATUSES[b.status]) return { error: 'Неизвестный статус' };
  const mins = Number(b.minutes);
  const until = Number.isFinite(mins) && mins > 0 ? new Date(now + Math.min(mins, 24 * 60) * 60000) : null;
  const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(b.tz || '')) ? String(b.tz).slice(0, 40) : null;
  return { status: { status: b.status, text: clean(b.text, 80) || null, until, tz } };
}
// что показывать другим: не в сети — «не в сети»; срок вышел — снова «на связи»
function effective(row, online, now = Date.now()) {
  if (!online) return { online: false, status: 'offline', text: null, until: null, tz: row?.tz || null };
  if (!row || (row.until && new Date(row.until).getTime() < now)) return { online: true, status: 'available', text: null, until: null, tz: row?.tz || null };
  return { online: true, status: row.status, text: row.text, until: row.until, tz: row.tz };
}
// «Не беспокоить» и «Работаю» — вызов приходит без push
const quiet = (status) => status === 'dnd' || status === 'focus';
const code = () => require('node:crypto').randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8).toUpperCase();

module.exports = { clean, STATUSES, EMOJI, LIMITS, validateTeam, validateStatus, effective, quiet, code };
