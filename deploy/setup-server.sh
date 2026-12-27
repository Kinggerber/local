#!/usr/bin/env bash
# Первичная настройка нового сервера Ubuntu 22.04/24.04 (от root):
#   bash deploy/setup-server.sh               — Docker, файрвол (SSH, 80, 443, TURN для звонков), swap, автообновления
#   bash deploy/setup-server.sh --no-voice    — без портов TURN (если звонки идут через чужой TURN)
# Скрипт можно запускать повторно: уже сделанное он пропускает.
set -euo pipefail
VOICE=1
[ "${1:-}" = "--no-voice" ] && VOICE=0
[ "$(id -u)" = 0 ] || { echo "Запустите от root: sudo bash deploy/setup-server.sh"; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "ВНИМАНИЕ: скрипт проверен для Ubuntu, у вас ${PRETTY_NAME:-неизвестная система}"

echo "== Пакеты и автообновления безопасности"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl ufw fail2ban unattended-upgrades openssl
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== Docker"
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh; fi
systemctl enable --now docker
docker compose version

echo "== Файрвол: SSH, HTTP, HTTPS$([ $VOICE = 1 ] && echo ', TURN')"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
if [ $VOICE = 1 ]; then
  ufw allow 3478/tcp
  ufw allow 3478/udp
  ufw allow 49160:49200/udp
fi
ufw --force enable
ufw status verbose | head -20

echo "== Защита SSH от перебора паролей (fail2ban)"
systemctl enable --now fail2ban

echo "== Swap 2 ГБ (если его нет): сборка образов и пики нагрузки не уронят сервер"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
free -h

echo "== Образ песочницы"
docker pull node:22-alpine

echo
echo "Готово. Дальше: bash deploy/init-env.sh ваш-домен ваш@email, затем заполните .env и bash deploy/up.sh"
