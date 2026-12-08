# UniAssist API server (Node/Express) — image for Cloudflare Containers.
# Built and pushed by `wrangler deploy` from cloudflare/ (linux/amd64).
FROM node:22-slim

# Dates without a zone ("today", deadline days) are Pakistan dates, as on a
# developer laptop; the container would otherwise run in UTC.
ENV NODE_ENV=production TZ=Asia/Karachi
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY . .

# uploads/ is scratch space only: with R2 configured every upload is also
# stored in the bucket (services/fileStore.js), since this disk is wiped
# whenever the container sleeps or is redeployed.
RUN mkdir -p uploads && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["node", "server.js"]
