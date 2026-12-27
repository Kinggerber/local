#!/bin/sh
# Резервная копия базы: сразу и затем каждые 24 часа. Формат pg_dump -Fc (сжатый, восстанавливается
# через deploy/restore.sh). Хранится BACKUP_KEEP_DAYS дней.
set -u
umask 077 # в копиях все данные пользователей: читать может только владелец
KEEP="${BACKUP_KEEP_DAYS:-14}"
mkdir -p /backups
while true; do
  f="/backups/battle-$(date -u +%Y-%m-%d_%H%M).dump"
  if pg_dump -Fc -f "$f.part" && mv "$f.part" "$f"; then
    echo "$(date -u +%FT%TZ) копия готова: $(basename "$f") ($(du -h "$f" | cut -f1))"
  else
    rm -f "$f.part"
    echo "$(date -u +%FT%TZ) ОШИБКА: копия базы не сделана" >&2
  fi
  find /backups -name 'battle-*.dump' -mtime +"$KEEP" -delete
  sleep 86400
done
