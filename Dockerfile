FROM node:24-bookworm-slim AS base

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
COPY api/package.json api/package.json
COPY extension/package.json extension/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY web/package.json web/package.json
COPY workers/package.json workers/package.json

FROM base AS build

ARG VITE_API_ORIGIN=http://localhost:4000
ENV VITE_API_ORIGIN=${VITE_API_ORIGIN}

RUN npm ci

COPY . .

RUN npm run db:generate
RUN npm run build --workspace api
RUN npm run build --workspace workers
RUN npm run build --workspace web

FROM build AS production-deps

RUN npm prune --omit=dev \
  && rm -rf node_modules/prisma node_modules/@prisma/config node_modules/effect

FROM production-deps AS api

ENV NODE_ENV=production
EXPOSE 4000

CMD ["npm", "run", "start", "--workspace", "api"]

FROM production-deps AS workers

ENV NODE_ENV=production
EXPOSE 4100

CMD ["npm", "run", "start", "--workspace", "workers"]

FROM nginx:1.27-alpine AS web

COPY infra/nginx/web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
