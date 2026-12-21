FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/services/commerce/package.json backend/services/commerce/
RUN npm ci --workspace @bytebay/commerce --omit=dev --no-audit --no-fund
COPY backend/services/commerce/src backend/services/commerce/src
USER node
WORKDIR /app/backend/services/commerce
ENTRYPOINT ["node"]
