# The server and the built web app in one image. See deploy/compose.yml.
FROM node:26-alpine AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM manifests AS web
RUN npm ci --workspace @krikbuzz/web --workspace @krikbuzz/shared --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build --workspace @krikbuzz/web

FROM manifests
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
RUN npm ci --omit=dev --workspace @krikbuzz/server --workspace @krikbuzz/shared --no-audit --no-fund \
  && npm cache clean --force
COPY packages/shared packages/shared
COPY apps/server apps/server
COPY --from=web /app/apps/web/dist apps/web/dist
USER node
EXPOSE 4000
# Node runs TypeScript itself. Started directly, so that it gets the stop signal and closes cleanly.
CMD ["node", "apps/server/src/index.ts"]
