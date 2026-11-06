# Образ API для продакшена. Собирается из docker compose в папке deploy/.
FROM node:22-bookworm-slim AS base
# openssl нужен движку Prisma
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Сборка: все зависимости, компиляция API и служебных команд
FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps
COPY . .
RUN npx prisma generate && npm run build && npm run build:scripts

# Только то, что нужно для работы
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --legacy-peer-deps --omit=dev && npx prisma generate && npm cache clean --force

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-scripts ./dist-scripts
COPY package.json ./
COPY prisma ./prisma
# Загруженные файлы живут в томе, смонтированном сюда
RUN mkdir -p uploads && chown -R node:node /app
USER node
EXPOSE 4000
# Миграции применяются при каждом запуске: новые — накатятся, старые пропустятся
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main"]
