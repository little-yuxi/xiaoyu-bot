FROM node:22-alpine

ENV NODE_ENV=production \
    MIYOUCABIN_HOST=0.0.0.0 \
    MIYOUCABIN_PORT=8730 \
    MIYOUCABIN_CONFIG=/data/config.json \
    MIYOUCABIN_DATA_DIR=/data

WORKDIR /app
COPY . .
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 8730
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O - http://127.0.0.1:8730/healthz >/dev/null 2>&1 || exit 1
CMD ["node", "src/cli.mjs", "start"]
