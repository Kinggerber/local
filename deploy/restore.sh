#!/usr/bin/env bash
# Восстановление базы из резервной копии (ЗАМЕНЯЕТ текущие данные):
#   bash deploy/restore.sh db-backups/battle-2026-11-28_0300.dump
set -euo pipefail
cd "$(dirname "$0")/.."
f="${1:-}"
[ -f "$f" ] || { echo "Укажите файл копии, например: bash deploy/restore.sh db-backups/$(ls db-backups 2>/dev/null | tail -1)"; exit 1; }
echo "Будут заменены ВСЕ данные сайта данными из $f."
read -r -p "Продолжить? Напишите yes: " ok
[ "$ok" = yes ] || { echo "Отменено"; exit 1; }
docker compose stop app
docker compose exec -T db pg_restore -U battle -d battle --clean --if-exists --no-owner < "$f"
docker compose start app
echo "Готово: база восстановлена, сайт запущен."
