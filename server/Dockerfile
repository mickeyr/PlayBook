FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json playwright.config.ts ./
COPY public ./public
COPY src ./src
COPY e2e ./e2e
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY server/server.mjs server/index.mjs ./
COPY --from=build /app/dist ./public
ENV PORT=8787 DB_PATH=/data/playbooks.db PUBLIC_DIR=/app/public
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8787
USER node
CMD ["node", "index.mjs"]
