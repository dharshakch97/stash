# The web pages are built first, then copied into a smaller image that runs the server.
FROM node:24-trixie-slim AS web
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @stash/web

FROM node:24-trixie-slim
# Before the code, so changing the code does not download these again.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && python3 -m venv /opt/yt-dlp \
  && /opt/yt-dlp/bin/pip install --no-cache-dir "yt-dlp[default]"
WORKDIR /app
# --chown because the files may be readable only by their owner on the computer they come from.
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps/server/package.json apps/server/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node packages/shared/package.json packages/shared/
RUN npm ci --omit=dev -w @stash/server -w @stash/shared && npm cache clean --force
COPY --chown=node:node packages/shared packages/shared
COPY --chown=node:node apps/server apps/server
COPY --chown=node:node --from=web /app/apps/web/dist apps/web/dist
RUN mkdir /stash && chown node:node /stash

ENV NODE_ENV=production STASH_IN_DOCKER=1 STASH_DIR=/stash STASH_HOST=0.0.0.0 PORT=4310 YTDLP_PATH=/opt/yt-dlp/bin/yt-dlp
USER node
WORKDIR /app/apps/server
EXPOSE 4310
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4310/api/settings').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "src/index.ts"]
