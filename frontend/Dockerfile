FROM node:24-alpine AS builder
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci

COPY .postcssrc.json angular.json ngsw-config.json proxy.conf.json tsconfig.json tsconfig.app.json tsconfig.spec.json ./
COPY libs libs
COPY public public
COPY src src

RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4200
ENV API_UPSTREAM_URL=http://backend:8080

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=builder --chown=node:node /build/dist/homestay ./dist/homestay

USER node
EXPOSE 4200

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4200/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/homestay/server/server.mjs"]
