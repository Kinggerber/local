#!/usr/bin/env bash
# Поднимает сервер с тестовыми настройками и прогоняет все тесты.
set -euo pipefail
cd "$(dirname "$0")/.."
export PORT=${PORT:-3999} TIME_LIMIT_SEC=30 VOTE_SEC=2 AUTH_IP_LIMIT=1000
export ADMIN_EMAILS=moderator@test.local,chatmod@test.local,intadmin@test.local,mediaadmin@test.local,menaadmin@test.local FREE_PRACTICE_PER_DAY=2
export APP_URL="http://localhost:$PORT"
export GOOGLE_CLIENT_ID=test-client GOOGLE_CLIENT_SECRET=test-secret FAKE_GOOGLE_PORT=4999
export GOOGLE_AUTH_URL="http://localhost:4999/auth" GOOGLE_TOKEN_URL="http://localhost:4999/token"
export DEV_MAIL_OUTBOX="$(mktemp)"
# Отдельная база: тесты не попадают в рабочий рейтинг. Пересоздаётся при каждом прогоне.
export DATABASE_URL=${TEST_DATABASE_URL:-postgres://battle:battle@localhost:5432/battle_test}
ADMIN_URL="${DATABASE_URL%/*}/postgres"
DB_NAME="${DATABASE_URL##*/}"
psql "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS \"$DB_NAME\"" -c "CREATE DATABASE \"$DB_NAME\"" >/dev/null
# Поддельные OpenAI-совместимый API и Gemini: сервер видит их как обычных провайдеров
FAKE_PROVIDERS_PORT=4997 node test/fake-providers.js >/dev/null &
FAKE=$!
FAKE_OPENDATA_PORT=4995 node test/fake-opendata.js >/dev/null &
FAKE_OD=$!
export WEATHER_API_URL=http://localhost:4995/meteo/forecast GEOCODE_API_URL=http://localhost:4995/meteo/search RATES_API_URL=http://localhost:4995/rates
export YOUTUBE_API_KEY=test-yt-key YOUTUBE_API_URL=http://localhost:4995/youtube OEMBED_YOUTUBE=http://localhost:4995/oembed/youtube OEMBED_TIKTOK=http://localhost:4995/oembed/tiktok OEMBED_VIMEO=http://localhost:4995/oembed/vimeo
export VOICE_STUN='' PUSH_ALLOW_HOSTS=localhost
export SMS_PROVIDER=twilio TWILIO_URL=http://localhost:4995/twilio TWILIO_SID=AC123 TWILIO_TOKEN=tok TWILIO_FROM=+15550001111 SMS_IP_LIMIT=200 SMS_IP_DAY=500
export NEWS_ALLOW_PRIVATE=1 NEWS_FEEDS='[{"url":"http://localhost:4995/feeds/main","title":"Главное тест","category":"main"},{"url":"http://localhost:4995/feeds/tech","title":"Техно тест","category":"tech"},{"url":"http://localhost:4995/feeds/science","title":"Наука тест","category":"science"},{"url":"http://localhost:4995/feeds/broken","title":"Сломанная","category":"world"}]'
export OVERPASS_URL=http://localhost:4995/overpass ROUTE_URL=http://localhost:4995/route TILE_URL='http://localhost:4995/tiles/{z}/{x}/{y}.png'
export OPENAI_API_KEY=test-openai-key OPENAI_MODEL=test-gpt OPENAI_BASE_URL=http://localhost:4997/openai/v1
export GEMINI_API_KEY=test-gemini-key GEMINI_MODEL=test-gemini GEMINI_BASE_URL=http://localhost:4997/gemini/v1beta
LOG="$(mktemp)"
node server.js >"$LOG" 2>&1 &
SERVER=$!
trap 'kill $SERVER $FAKE $FAKE_OD 2>/dev/null; rm -f "$DEV_MAIL_OUTBOX"' EXIT
for _ in $(seq 50); do curl -sf "http://localhost:$PORT/api/models" >/dev/null && break; sleep 0.1; done
node test/matchmaking-unit.js
node test/progression-unit.js
node test/community-unit.js
node test/seasons-unit.js
node test/weather-unit.js
node test/interests-unit.js
node test/sky-unit.js
node test/tracker-unit.js
node test/map-unit.js
node test/video-unit.js
node test/import-unit.js
node test/posts-unit.js
node test/world-unit.js
node test/voice-unit.js
node test/news-unit.js
node test/close-unit.js
node test/scene3d-unit.js
node test/sms-unit.js
FAKE_PROVIDERS_PORT=4998 node test/providers.js
node test/showcase-unit.js
node test/infra.js
node test/sandbox.js
node test/challenges.js
node test/auth.js
node test/e2e.js
node test/matchmaking.js
node test/showcase.js
node test/subscription.js
node test/freeform.js
node test/tabs.js
node test/progression.js
node test/chat.js
node test/community.js
node test/settings.js
node test/weather.js
node test/interests.js
node test/atmosphere.js
node test/tracker.js
node test/map.js
node test/video.js
node test/posts.js
node test/world.js
node test/voice.js
node test/news.js
node test/close.js
node test/avatar3d.js
node test/scene3d.js
node test/phone.js
node test/creative.js
node test/career.js
node test/media.js
node test/security.js
node test/account.js
node test/windows.js
node test/push.js
node test/avatar-photo.js
node test/myworld.js
node test/builder.js
node test/guests.js
node test/city.js
node test/country.js
node test/bigmap.js
node test/bignav.js
node test/bigrules.js
node test/bigwork.js
node test/bigplaces.js
node test/bigcircuit.js
node test/bigrooms.js
node test/bigtransit.js
node test/bighome.js
node test/bigvisit.js
node test/bigrail.js
node test/bignew.js
node test/bigresort.js
node test/bigyard.js
node test/bigboat.js
node test/bigair.js
node test/bigbank.js
node test/bigfaith.js
node test/bigfamily.js
node test/biglife.js
node test/bigshops.js
node test/bigphones.js
node test/bigflat.js
node test/bigregatta.js
node test/bigaddr.js
node test/bigtogether.js
node test/bigstory.js
node test/bigstory2.js
node test/bigphone.js
node test/bigvoice.js
node test/bigcabin.js
node test/bigduo.js
node test/bigduo2.js
node test/bigduo3.js
node test/gates.js
node test/friend-gates.js
node test/uzmulti.js
node test/uzrace.js
node test/gpsrun.js
node test/holy.js
node test/comfort.js
node test/services.js
node test/life.js
node test/account-security.js
node test/messenger.js
node test/channels.js
node test/calls.js
node test/home.js
node test/import.js
node test/formula.js
node test/formula-online.js
node test/uiicons.js
node test/i18n.js
node test/i18n-places.js
node test/mena.js
node test/teams.js
node test/browser-login.js
grep "песочница" "$LOG"
if grep -q "DB error\|HTTP error\|НЕОБРАБОТАННАЯ\|prompt failed" "$LOG"; then echo "Ошибки в логе сервера:"; grep -A5 "DB error\|HTTP error\|НЕОБРАБОТАННАЯ\|prompt failed" "$LOG"; exit 1; fi
