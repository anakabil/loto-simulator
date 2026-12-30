# LOTO Simulator untuk Coolify (build pack Dockerfile) atau Docker biasa.
# Satu kontainer berisi permainan (index.html, vo/, musik/, video/, img/) dan server akun, klasemen, serta podium.
# Basis data SQLite disimpan di /data: pasang penyimpanan persisten (volume) ke /data agar data tidak hilang saat deploy ulang.
# Proses dimulai sebagai root hanya untuk menyiapkan /data, lalu server menurunkan hak aksesnya ke pengguna "node".
FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=:: \
    PORT=8080 \
    STATIC_DIR=/app \
    DB_PATH=/data/loto.db \
    TRUST_PROXY=1 \
    RUN_AS_USER=node

WORKDIR /app
COPY index.html ./
COPY img ./img
COPY vo ./vo
COPY musik ./musik
COPY video ./video
COPY server ./server
RUN mkdir -p /data && chown node:node /data

WORKDIR /app/server
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
