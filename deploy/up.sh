#!/usr/bin/env bash
# Запуск и обновление Local одной командой:
#   bash deploy/up.sh          — проверка настроек, сборка, запуск (HTTPS через Caddy и свой TURN для звонков)
#   bash deploy/up.sh --no-https — без Caddy: если HTTPS делает ваш прокси (сайт на 127.0.0.1:3000)
# Повторный запуск после git pull — обновление: миграции базы применяются сами, данные не теряются.
set -euo pipefail
cd "$(dirname "$0")/.."
get() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; } # нет строки — пусто, а не выход

echo "== Проверка настроек"
bash deploy/check.sh || { echo; echo "Запуск остановлен: исправьте пункты с ✗."; exit 1; }

PROFILES=()
[ "${1:-}" = "--no-https" ] || PROFILES+=(--profile https)
if [ -n "$(get VOICE_TURN_URL)" ] && [ -n "$(get VOICE_TURN_SECRET)" ] && [ -n "$(get TURN_EXTERNAL_IP)" ]; then
  case "$(get VOICE_TURN_URL)" in *"$(get DOMAIN)"*) PROFILES+=(--profile voice) ;; esac # свой coturn — только если TURN на нашем домене
fi

echo
echo "== Сборка и запуск: docker compose ${PROFILES[*]} up -d --build"
docker compose "${PROFILES[@]}" up -d --build --remove-orphans

echo
echo "== Ждём, пока сайт ответит"
port=$(get APP_PORT); port=${port:-3000}
for i in $(seq 90); do
  if curl -fsS "http://127.0.0.1:$port/healthz" >/dev/null 2>&1; then
    echo "  ✓ сайт работает (127.0.0.1:$port)"
    docker compose "${PROFILES[@]}" ps --format 'table {{.Service}}\t{{.Status}}'
    echo
    if [ "${1:-}" != "--no-https" ]; then echo "Откройте https://$(get DOMAIN) — первый HTTPS-сертификат Caddy получает за минуту-две."; fi
    exit 0
  fi
  sleep 2
done
echo "  ✗ сайт не ответил за 3 минуты. Последние строки журнала:"
docker compose logs --tail 40 app
exit 1
