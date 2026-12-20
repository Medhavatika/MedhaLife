# MedhaSkill: one container serving the site and its API.
#   docker build -t medhaskill .
#   docker run -d -p 3000:3000 -v medhaskill-data:/app/data \
#     -e PUBLIC_URL=https://your-domain -e TRUST_PROXY=1 medhaskill
# Put an HTTPS proxy in front: production cookies are sent over HTTPS only.

FROM node:24-slim

ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/app/data/medhaskill.db

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .
RUN mkdir -p /app/data && chown node:node /app/data

USER node
VOLUME ["/app/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
