FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /build
COPY package*.json tsconfig.json ./
RUN npm ci --ignore-scripts
COPY src/ src/
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV WEB_ROOT=/app/dist PORT=8080 TELEMETRY=off GAME_EVENTS=false
COPY --from=build /build/dist/ dist/
COPY deploy/assets.json deploy/
COPY deploy/obs/*.mjs deploy/obs/
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s CMD ["node","-e","fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","deploy/obs/server.mjs"]
