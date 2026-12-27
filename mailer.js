// Отправка ссылки для входа.
//   SMTP_URL задан  -> письмо через SMTP (подходит любой почтовый сервис), например
//                      smtps://user:password@smtp.example.com:465
//   SMTP_URL не задан -> ссылка печатается в лог (только разработка; в продакшене вход по почте выключен)
// DEV_MAIL_OUTBOX=path дополнительно пишет письма в файл (JSON по строке) для тестов.
const fs = require('node:fs');

const FROM = process.env.MAIL_FROM || 'Local <no-reply@localhost>';
let transport = null;
let transportUrl;

// транспорт пересоздаётся, если SMTP_URL поменялся (и исчезает, если его убрали)
function getTransport() {
  const url = process.env.SMTP_URL || null;
  if (url !== transportUrl) {
    transportUrl = url;
    transport = url ? require('nodemailer').createTransport(url, { from: process.env.MAIL_FROM || FROM }) : null;
  }
  return transport;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function render(link) {
  const text = `Чтобы войти в Local, откройте ссылку и нажмите «Войти»:\n\n${link}\n\nСсылка действует 15 минут и срабатывает один раз. Если вы не запрашивали вход, просто удалите это письмо.`;
  const html = `<p>Чтобы войти в Local, откройте ссылку и нажмите «Войти»:</p>
<p><a href="${esc(link)}">Войти в Local</a></p>
<p style="color:#666">Ссылка действует 15 минут и срабатывает один раз. Если вы не запрашивали вход, просто удалите это письмо.</p>`;
  return { subject: 'Вход в Local', text, html };
}

async function sendLoginLink(email, link) {
  const t = getTransport();
  if (t) {
    await t.sendMail({ to: email, ...render(link) });
  } else {
    if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_DEV_MAILER) {
      throw Object.assign(new Error('Почта не настроена: задайте SMTP_URL'), { status: 503 });
    }
    console.log(`[mail] ссылка для входа ${email}: ${link}`);
  }
  if (process.env.DEV_MAIL_OUTBOX) {
    fs.appendFileSync(process.env.DEV_MAIL_OUTBOX, JSON.stringify({ to: email, link, at: Date.now() }) + '\n');
  }
}

const mailConfigured = () => Boolean(process.env.SMTP_URL);

// оповещение о новом входе: устройство, способ, неполный IP и что делать, если это не вы
async function sendSecurityAlert(email, { title, body }) {
  const text = `${title}\n\n${body}\n\nЕсли это были не вы: откройте Local → «🔐 Безопасность», нажмите «Завершить все другие сеансы» и включите двухфакторную защиту. Никому не сообщайте коды входа.`;
  const html = `<p><b>${esc(title)}</b></p><p>${esc(body)}</p><p style="color:#666">Если это были не вы: откройте Local → «🔐 Безопасность», нажмите «Завершить все другие сеансы» и включите двухфакторную защиту. Никому не сообщайте коды входа.</p>`;
  const t = getTransport();
  if (t) await t.sendMail({ to: email, subject: title, text, html });
  if (process.env.DEV_MAIL_OUTBOX) fs.appendFileSync(process.env.DEV_MAIL_OUTBOX, JSON.stringify({ to: email, alert: title, body, at: Date.now() }) + '\n');
}

module.exports = { sendSecurityAlert, sendLoginLink, mailConfigured, render };
