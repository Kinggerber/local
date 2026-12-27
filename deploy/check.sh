#!/usr/bin/env bash
# Проверка перед запуском: настройки в .env, DNS, порты, ресурсы сервера.
#   bash deploy/check.sh
# ✗ — запуск не получится или будет небезопасным; ! — работать будет, но стоит поправить.
set -uo pipefail
cd "$(dirname "$0")/.."
ERR=0; WARN=0
ok()   { echo "  ✓ $*"; }
warn() { echo "  ! $*"; WARN=$((WARN+1)); }
bad()  { echo "  ✗ $*"; ERR=$((ERR+1)); }
[ -f .env ] || { echo "Нет .env — запустите bash deploy/init-env.sh"; exit 1; }
get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }

echo "Адрес"
APP_URL=$(get APP_URL); DOMAIN=$(get DOMAIN)
[[ "$APP_URL" == https://* ]] && ok "APP_URL $APP_URL" || bad "APP_URL должен начинаться с https:// (сейчас: '${APP_URL}')"
[ -n "$DOMAIN" ] && [ "$DOMAIN" != battle.example.com ] && ok "DOMAIN $DOMAIN" || bad "DOMAIN не задан (или пример battle.example.com)"
[ "${APP_URL#https://}" = "$DOMAIN" ] || [ "${APP_URL#https://}" = "$DOMAIN/" ] || bad "APP_URL и DOMAIN различаются: $APP_URL / $DOMAIN"

echo "Секреты"
for k in POSTGRES_PASSWORD RUNNER_TOKEN; do
  v=$(get $k)
  if [ ${#v} -lt 32 ]; then bad "$k короче 32 символов (bash deploy/init-env.sh)"
  elif ! [[ "$v" =~ ^[A-Za-z0-9]+$ ]]; then bad "$k: только латинские буквы и цифры"
  else ok "$k"; fi
done
[ "$(stat -c %a .env)" = 600 ] && ok ".env доступен только владельцу" || warn ".env читают другие пользователи: chmod 600 .env"

echo "Вход"
LOGIN=0
[ -n "$(get SMTP_URL)" ] && { ok "почта (SMTP)"; LOGIN=1; }
[ -n "$(get GOOGLE_CLIENT_ID)" ] && [ -n "$(get GOOGLE_CLIENT_SECRET)" ] && { ok "Google"; LOGIN=1; }
SMS=$(get SMS_PROVIDER)
if [ -n "$SMS" ]; then
  LOGIN=1
  case "$SMS" in
    eskiz)  [ -n "$(get ESKIZ_EMAIL)" ] && [ -n "$(get ESKIZ_PASSWORD)" ] && ok "SMS: Eskiz" || bad "SMS: нужны ESKIZ_EMAIL и ESKIZ_PASSWORD" ;;
    twilio) [ -n "$(get TWILIO_SID)" ] && [ -n "$(get TWILIO_TOKEN)" ] && [ -n "$(get TWILIO_FROM)" ] && ok "SMS: Twilio" || bad "SMS: нужны TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM" ;;
    smsru)  [ -n "$(get SMSRU_API_ID)" ] && ok "SMS: SMS.ru" || bad "SMS: нужен SMSRU_API_ID" ;;
    *) bad "SMS_PROVIDER: eskiz, twilio или smsru (сейчас: $SMS)" ;;
  esac
  p=$(get SMS_CODE_PEPPER); [ ${#p} -ge 32 ] || bad "SMS_CODE_PEPPER: длинная случайная строка (bash deploy/init-env.sh)"
  [ "$(get SMS_ALLOWED_PREFIXES)" = "*" ] && warn "SMS_ALLOWED_PREFIXES=* — SMS в любые страны, риск накрутки счёта"
fi
[ $LOGIN = 1 ] || bad "не настроен ни один способ входа: SMTP_URL, Google или SMS"
[ -n "$(get ADMIN_EMAILS)" ] && ok "администраторы: $(get ADMIN_EMAILS)" || warn "ADMIN_EMAILS пуст — некому модерировать"

echo "Модели и сервисы"
[ -n "$(get ANTHROPIC_API_KEY)" ] && ok "Claude (ANTHROPIC_API_KEY)" || warn "нет ANTHROPIC_API_KEY — только тестовая модель и тестовый судья"
[ -n "$(get OPENAI_API_KEY)" ] && [ -z "$(get OPENAI_MODEL)" ] && warn "OPENAI_API_KEY без OPENAI_MODEL — провайдер не включится"
[ -n "$(get GEMINI_API_KEY)" ] && [ -z "$(get GEMINI_MODEL)" ] && warn "GEMINI_API_KEY без GEMINI_MODEL — провайдер не включится"
[ -n "$(get YOUTUBE_API_KEY)" ] && ok "YouTube" || warn "нет YOUTUBE_API_KEY — видеолента только из ссылок, которые добавят люди"
if [ -n "$(get VOICE_TURN_URL)" ]; then
  [ -n "$(get VOICE_TURN_SECRET)" ] || [ -n "$(get VOICE_TURN_PASS)" ] && ok "TURN для голоса" || bad "VOICE_TURN_URL без VOICE_TURN_SECRET"
  [ -n "$(get TURN_EXTERNAL_IP)" ] || warn "TURN_EXTERNAL_IP пуст — нужен для --profile voice"
else
  warn "TURN не настроен — звонки между мобильной сетью и Wi-Fi часто не соединятся (bash deploy/init-env.sh ваш-домен)"
fi
[ "$(get DEV_SHOW_LOGIN_LINK)" = 1 ] && warn "DEV_SHOW_LOGIN_LINK=1 в .env — в продакшене игнорируется, лучше убрать"
[ -n "$(get ALLOW_DEV_MAILER)" ] && bad "ALLOW_DEV_MAILER задан — ссылки входа будут в логах вместо почты"

echo "Сервер"
if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then ok "Docker и docker compose"; else bad "нет Docker: bash deploy/setup-server.sh"; fi
mem=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo); swp=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
[ "$mem" -ge 3500 ] && ok "память ${mem} МБ" || warn "память ${mem} МБ — рекомендуется от 4 ГБ"
[ "$swp" -gt 0 ] && ok "swap ${swp} МБ" || warn "нет swap — при нехватке памяти процессы будут падать"
disk=$(df -Pm . | awk 'NR==2 {print $4}')
[ "$disk" -ge 10000 ] && ok "свободно на диске $((disk/1024)) ГБ" || warn "свободно на диске $((disk/1024)) ГБ — рекомендуется от 10 ГБ"
if command -v ss >/dev/null; then
  busy=$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null | grep -v docker-proxy || true)
  [ -z "$busy" ] || docker compose ps caddy 2>/dev/null | grep -q Up || warn "порты 80/443 заняты другой программой (nginx, apache?) — Caddy не запустится"
fi

echo "DNS"
if [ -n "$DOMAIN" ] && command -v getent >/dev/null; then
  dns=$(getent ahostsv4 "$DOMAIN" | awk '{print $1}' | sort -u | tr '\n' ' ')
  mine=$(hostname -I 2>/dev/null)
  if [ -z "$dns" ]; then bad "$DOMAIN не находится в DNS — добавьте A-запись на IP сервера"
  else
    hit=0; for ip in $dns; do [[ " $mine " == *" $ip "* ]] && hit=1; done
    [ $hit = 1 ] && ok "$DOMAIN → $dns(этот сервер)" || warn "$DOMAIN → $dns, у сервера: $mine — проверьте A-запись (за NAT/Cloudflare это нормально)"
  fi
fi

echo
if [ $ERR -gt 0 ]; then echo "Ошибок: $ERR, замечаний: $WARN. Исправьте ✗ и запустите проверку снова."; exit 1; fi
echo "Можно запускать (замечаний: $WARN): bash deploy/up.sh"
