# Один образ, две цели: app (веб-сервер) и runner (песочница с доступом к Docker).
FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
# права из исходников не важны: всё приложение доступно на чтение, запись не нужна
RUN chmod -R a+rX,go-w /app
ENV NODE_ENV=production

# Веб-сервер: без доступа к Docker, от непривилегированного пользователя
FROM base AS app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
CMD ["node", "server.js"]

# Раннер: запускает контейнеры песочницы через docker.sock хоста. Только во внутренней сети.
FROM base AS runner
# Docker CLI — пакетом Alpine (берётся с dl-cdn.alpinelinux.org, а не из реестра образов:
# так сборка работает и там, где реестр или его зеркало, например mirror.gcr.io, недоступны)
RUN apk add --no-cache docker-cli
EXPOSE 8081
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s CMD wget -qO- http://127.0.0.1:8081/healthz >/dev/null || exit 1
CMD ["node", "sandbox/runner-server.js"]
