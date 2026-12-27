#!/usr/bin/env bash
# Создаёт .env из .env.example и заполняет пароли и секреты случайными значениями.
#   bash deploy/init-env.sh                          — только секреты
#   bash deploy/init-env.sh battle.uz admin@mail.uz  — плюс домен и email администратора
# Уже заполненные значения не меняются: скрипт безопасно запускать повторно.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { cp .env.example .env; echo "создан .env"; }
chmod 600 .env

get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
put() { # ключ значение: заменить строку или дописать в конец
  if grep -qE "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}

for k in POSTGRES_PASSWORD RUNNER_TOKEN SMS_CODE_PEPPER VOICE_TURN_SECRET METRICS_TOKEN; do
  if [ -z "$(get $k)" ]; then put "$k" "$(openssl rand -hex 32)"; echo "  $k: сгенерирован"; fi
done

DOMAIN="${1:-}"; ADMIN="${2:-}"
if [ -n "$DOMAIN" ]; then
  DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
  [[ "$DOMAIN" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "Странный домен: $DOMAIN"; exit 1; }
  put DOMAIN "$DOMAIN"; put APP_URL "https://$DOMAIN"
  put MAIL_FROM "Local <no-reply@$DOMAIN>"
  echo "  домен: https://$DOMAIN"
  # свой TURN для звонков (coturn из docker-compose.yml): без него звонки между мобильной сетью и Wi-Fi часто не соединяются
  if [ -z "$(get VOICE_TURN_URL)" ]; then put VOICE_TURN_URL "turn:$DOMAIN:3478?transport=udp,turn:$DOMAIN:3478?transport=tcp"; echo "  TURN для звонков: $DOMAIN:3478"; fi
fi
if [ -n "$ADMIN" ]; then put ADMIN_EMAILS "$ADMIN"; echo "  администратор: $ADMIN"; fi

# публичный IP сервера — для TURN (звонки и голосовой чат)
if [ -z "$(get TURN_EXTERNAL_IP)" ]; then
  ip=$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -vE '^(10\.|127\.|192\.0\.2\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|$)' | grep -E '^[0-9.]+$' | head -1 || true)
  [ -n "$ip" ] && { put TURN_EXTERNAL_IP "$ip"; echo "  TURN_EXTERNAL_IP: $ip"; }
fi

echo
echo "Дальше откройте .env (nano .env) и заполните вход (SMTP_URL или Google) и ANTHROPIC_API_KEY,"
echo "затем проверьте и запустите: bash deploy/up.sh"
