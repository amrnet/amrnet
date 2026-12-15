# AMRnet web application image: the Express API and the built React client,
# served together by server.js on one port.
#
# (The nightly ingestion image is a different thing: see infra/aws-etl/.)
#
# Three stages, so the final image carries neither the client's 1 GB of
# build-time node_modules nor the root devDependencies:
#
#   deps     root production dependencies only     -> copied into runtime
#   build    root + client dependencies, then `craco build` -> client/build
#   runtime  node + prod deps + server code + client/build
#
#   docker build -t amrnet:latest .
#   docker run --init --env-file .env -p 8080:8080 amrnet:latest
#
# Keep the Node version in step with .nvmrc and package.json "engines".
ARG NODE_VERSION=22.8.0

# ---------------------------------------------------------------------------
# deps: production dependencies of the server
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app

# The lockfile is gitignored, so it may or may not be in the build context.
# `package-lock.json*` copies it when it exists and is not an error when not.
COPY package.json package-lock.json* .npmrc ./

# --ignore-scripts: the root "install" script cascades into client/ and
# "prepare" installs git hooks; neither belongs in a server image.
# A stale lockfile (it is not committed, so nothing keeps it current) makes
# `npm ci` refuse; fall back to `npm install` and say so in the build log.
RUN npm_install() { \
      if [ -f package-lock.json ] && npm ci "$@"; then return 0; fi; \
      [ -f package-lock.json ] && echo "WARNING: package-lock.json is out of sync with package.json; using npm install" >&2; \
      npm install "$@"; \
    } \
 && npm_install --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm cache clean --force

# ---------------------------------------------------------------------------
# build: compile the React client into client/build
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app

# npm run from client/ does not read the root .npmrc, and the client tree has
# peer conflicts (rodal vs react 18). Same setting as .github/workflows/ci.yml.
ENV NPM_CONFIG_LEGACY_PEER_DEPS=true

# Root dependencies first: several client imports (compress-json, jspdf,
# papaparse, downloadjs, ...) are declared in the ROOT package.json and
# resolve by Node's walk-up to /app/node_modules.
COPY package.json package-lock.json* .npmrc ./
RUN if [ -f package-lock.json ] && npm ci --ignore-scripts --no-audit --no-fund; then :; \
    else npm install --ignore-scripts --no-audit --no-fund; fi

# Client dependencies in their own layer, so editing client/src does not
# reinstall them.
COPY client/package.json client/package-lock.json* ./client/
RUN cd client \
 && if [ -f package-lock.json ] && npm ci --no-audit --no-fund; then :; \
    else npm install --no-audit --no-fund; fi

# The client imports ../../../shared (root shared/), so it comes along.
COPY shared ./shared
COPY client ./client

# Build-time switches. CRA bakes REACT_APP_* into the bundle at build time,
# so changing one needs a rebuild, not a restart.
ARG REACT_APP_ENVIRONMENT=production
ARG REACT_APP_SHOW_AMR_INSIGHTS=
ENV REACT_APP_ENVIRONMENT=${REACT_APP_ENVIRONMENT} \
    REACT_APP_SHOW_AMR_INSIGHTS=${REACT_APP_SHOW_AMR_INSIGHTS} \
    GENERATE_SOURCEMAP=false \
    CI=false \
    NODE_OPTIONS=--max-old-space-size=4096

RUN cd client && npm run build

# ---------------------------------------------------------------------------
# runtime: what actually runs
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node config ./config
COPY --chown=node:node controllers ./controllers
COPY --chown=node:node engine ./engine
COPY --chown=node:node middleware ./middleware
COPY --chown=node:node models ./models
COPY --chown=node:node routes ./routes
COPY --chown=node:node services ./services
COPY --chown=node:node shared ./shared
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node locales ./locales
COPY --chown=node:node assets ./assets
COPY --from=build --chown=node:node /app/client/build ./client/build

# Never run as root inside the container.
USER node

EXPOSE 8080

# Docker marks the container "unhealthy" if the server stops answering.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Run node directly, not through npm/yarn, so signals reach it. Start the
# container with --init (compose: init: true) so `docker stop` is immediate.
CMD ["node", "server.js"]
