# Backend for Coolify (or any Docker host). Secrets come from the host's environment settings, never the image.
# Mount a persistent volume at /app/data: it holds the bids still waiting, uploaded drawings and the spend cap.
FROM oven/bun:1.3-alpine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
ENV NODE_ENV=production PORT=3000 DATA_DIR=/app/data
VOLUME /app/data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/status >/dev/null || exit 1
CMD ["bun", "run", "src/index.ts"]
