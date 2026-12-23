FROM node:24-alpine AS base
RUN apk upgrade --no-cache
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force

FROM base AS builder
ARG BACKEND_URL=http://backend:8000
ENV BACKEND_URL=${BACKEND_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY . ./
RUN npm run build

FROM base AS runner
ARG BACKEND_URL=http://backend:8000
ENV NODE_ENV=production \
    BACKEND_URL=${BACKEND_URL} \
    PORT=3000 \
    HOSTNAME="0.0.0.0"

# The standalone server does not need package managers
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn*

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000

CMD ["node", "server.js"]
