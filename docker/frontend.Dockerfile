FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY admin/package.json ./admin/
COPY web/package.json ./web/
RUN npm ci --workspace admin --workspace web --include-workspace-root
ARG APP
COPY shared/ ./shared/
COPY ${APP}/ ./${APP}/
RUN npm run build --workspace="${APP}" && cp -r "${APP}/dist" /out

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out/ /usr/share/nginx/html/
