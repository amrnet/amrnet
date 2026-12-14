#!/usr/bin/env bash
#
# Deploy AMRnet onto a Nectar app node. Run it ON the node:
#
#   ./deploy-app.sh [branch]        # branch defaults to main
#
# /opt/amrnet becomes a checkout of the branch, built and running under pm2.
# The .env written by provision-app.sh is left alone — it is gitignored, so
# the reset below does not touch it.
#
set -euo pipefail
cd "$(dirname "$0")"
. ./common.sh

require_ubuntu_jammy

BRANCH="${1:-main}"
REPO="https://github.com/amrnet/amrnet.git"
APP_DIR="/opt/amrnet"
APP_NAME="amrnet"

[ -d "$APP_DIR" ] || die "$APP_DIR does not exist — run provision-app.sh first"
[ -r "$APP_DIR/.env" ] || die "$APP_DIR/.env is missing — run provision-app.sh first"

# SKIP_FETCH=1 builds whatever is already in $APP_DIR, for code put there by
# rsync from a working copy instead of pulled from origin. That is how
# deploy/deploy-production.sh ships to the EC2 box, and it is the only route
# for a branch that has not been pushed.
if [ "${SKIP_FETCH:-0}" = "1" ]; then
  step "Using the code already in $APP_DIR"
  cd "$APP_DIR"
  [ -f server.js ] || die "$APP_DIR has no server.js — rsync the tree there first"
  info "server.js is $(date -r server.js '+%Y-%m-%d %H:%M')"
else
  step "Fetching $BRANCH"
  cd "$APP_DIR"
  if [ ! -d .git ]; then
    git init -q
    git remote add origin "$REPO"
  fi
  git remote set-url origin "$REPO"
  git fetch -q --depth 1 origin "$BRANCH"
  # -f discards anything the last build left behind; .env is untracked and
  # gitignored, so it survives. Never 'git clean -x' here.
  git checkout -qf -B "$BRANCH" FETCH_HEAD
  info "at $(git rev-parse --short HEAD) ($BRANCH)"
fi

step "Installing server dependencies"
npm install --omit=dev --legacy-peer-deps

step "Building the client"
cd "$APP_DIR/client"
npm install --legacy-peer-deps
REACT_APP_ENVIRONMENT=production npm run build
[ -f "$APP_DIR/client/build/index.html" ] || die "the build produced no index.html"
info "build is $(du -sh "$APP_DIR/client/build" | cut -f1)"

step "Starting the app"
cd "$APP_DIR"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME" --update-env
else
  pm2 start server.js --name "$APP_NAME"
fi
pm2 save
# Survive a reboot. pm2 startup prints a sudo command; run it rather than
# asking whoever deploys next to paste it by hand.
eval "$(pm2 startup systemd -u "$USER" --hp "$HOME" | grep '^sudo ' || true)"

step "Checking it answers"
PORT="$(grep -E '^PORT=' "$APP_DIR/.env" | cut -d= -f2)"
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/"; then
    info "app answers on 127.0.0.1:${PORT}"
    break
  fi
  [ "$i" = 30 ] && die "the app never answered on port ${PORT} — check 'pm2 logs $APP_NAME'"
  sleep 2
done
curl -fsS -o /dev/null "http://127.0.0.1/" && info "nginx proxies it on port 80"

step "Done"
info "pm2:  $(pm2 jlist | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const a=JSON.parse(s).find(p=>p.name==="amrnet");console.log(a?a.pm2_env.status+", restarts "+a.pm2_env.restart_time:"not found")})')"
