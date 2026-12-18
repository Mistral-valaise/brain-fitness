FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /build
COPY package*.json tsconfig.json ./
RUN npm ci --ignore-scripts
COPY src/ src/
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV WEB_ROOT=/app/dist PORT=8080 TELEMETRY=off GAME_EVENTS=false
# Apply latest Alpine security patches (e.g. busybox/openssl/zlib) even before
# upstream Node base-image rebuilds land, and remove bundled package managers so
# unused npm/tar modules do not ship in the final image.
# Two apk upgrade passes handle apk-tools self-upgrade under QEMU arm64, where
# the first pass may exit after upgrading apk-tools before patching other packages.
RUN apk upgrade --no-cache \
 && apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=build /build/dist/ dist/
COPY deploy/assets.json deploy/
COPY deploy/obs/*.mjs deploy/obs/
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s CMD ["node","-e","fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","deploy/obs/server.mjs"]
