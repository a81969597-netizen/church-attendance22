# حضور — Church QR attendance
# Zero runtime dependencies: only Node 22+ (built-in SQLite).
FROM node:22-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    TZ=Africa/Cairo

COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY public ./public

# The SQLite database lives here. Mount a volume at /data so data survives restarts.
VOLUME ["/data"]
EXPOSE 8080

CMD ["node", "server.js"]
