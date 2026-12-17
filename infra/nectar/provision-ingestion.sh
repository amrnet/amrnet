#!/usr/bin/env bash
# Put the ingestion engine on the Nectar ops node.
#
# Run this ON amrnet-ops-1. It installs stages 1 to 4 of the engine, the
# upstream check that feeds the curation page, and the systemd units that run
# them. It does not touch the application nodes or publish anything: stage 5
# writes to MongoDB and stays behind the curator sign-in, on the app side.
#
#   ./provision-ingestion.sh [branch]        # default: development
#
# On AWS this half runs as a scheduled container (infra/aws-etl/). Nectar is
# OpenStack with no container service and no S3, so the ops node runs the same
# CLI directly and keeps artifacts on its own disk. The engine is identical --
# the container "adds nothing to what the CLI does", as its README puts it.

. "$(dirname "$0")/common.sh"

require_ubuntu_jammy

BRANCH="${1:-development}"
APP_DIR=/opt/amrnet-ops
ARTIFACT_DIR=/var/lib/amrnet/artifacts
REPO=https://github.com/amrnet/amrnet.git

[ -d "$APP_DIR" ] || die "$APP_DIR does not exist -- run provision-ops.sh first"
[ -r "$APP_DIR/.env" ] || die "$APP_DIR/.env is missing -- it carries MONGODB_URI"

step "Fetching $BRANCH"
cd "$APP_DIR"
if [ ! -d .git ]; then
  git init -q
  git remote add origin "$REPO"
fi
git remote set-url origin "$REPO"
git fetch -q --depth 1 origin "$BRANCH"
# -f discards whatever the last run left behind. .env is untracked and
# gitignored, so it survives. Never 'git clean -x' here.
git checkout -qf -B "$BRANCH" FETCH_HEAD
info "at $(git rev-parse --short HEAD) ($BRANCH)"

step "Installing dependencies"
# Stages 1 to 4 need none: engine/download, engine/harmonise, engine/catalogue
# and engine/artifact import only node builtins and shared/. Only
# check-upstream.js has real dependencies, mongodb and dotenv.
#
# --ignore-scripts is load-bearing. package.json's "install" script is
# 'cd client && npm install', which would drag the whole React client onto a
# node that will never serve a page.
#
# 'npm install' and not 'npm ci': package-lock.json is gitignored (.gitignore
# line 276), so it never reaches a server and ci has nothing to read. The app
# nodes install the same way, which is why deploy-app.sh works.
npm install --omit=dev --ignore-scripts --legacy-peer-deps 2>&1 | tail -3
node -e "require.resolve('mongodb'); require.resolve('dotenv')" 2>/dev/null ||
  die "mongodb or dotenv did not install -- check-upstream.js cannot run"
info "mongodb and dotenv present"

step "Artifact directory"
sudo mkdir -p "$ARTIFACT_DIR"
sudo chown "$(id -un):$(id -gn)" "$ARTIFACT_DIR"
info "$ARTIFACT_DIR ($(df -h "$ARTIFACT_DIR" | tail -1 | awk '{print $4}') free)"

step "Credentials"
# A missing credential is never a silent unauthenticated request: the engine
# errors at the point of use, and check-upstream reports the organism as
# skipped. So an incomplete set is usable, just partial.
missing=()
for k in PATHOGENWATCH_API_KEY ENTEROBASE_API_TOKEN ENTEROBASE_ECOLI_API_TOKEN; do
  if grep -qE "^${k}=.+" "$APP_DIR/.env"; then
    info "$k is set"
  else
    missing+=("$k")
    warn "$k is NOT set"
  fi
done

step "Installing the systemd units"
sudo tee /etc/systemd/system/amrnet-check-upstream.service >/dev/null <<UNIT
[Unit]
Description=AMRnet: record how much data is available upstream
Documentation=https://github.com/amrnet/amrnet/blob/development/infra/nectar/README.md
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$(id -un)
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node $APP_DIR/scripts/check-upstream.js
# Upstream is slow and occasionally wedges; do not leave a run hanging forever.
TimeoutStartSec=3600
Nice=10
UNIT

sudo tee /etc/systemd/system/amrnet-check-upstream.timer >/dev/null <<'UNIT'
[Unit]
Description=AMRnet: monthly upstream check

[Timer]
# The curation page says "never checked" until this has run once. Monthly is
# what the script's own documentation calls its default.
OnCalendar=monthly
RandomizedDelaySec=3600
Persistent=true

[Install]
WantedBy=timers.target
UNIT

sudo tee /etc/systemd/system/amrnet-etl.service >/dev/null <<UNIT
[Unit]
Description=AMRnet: build release artifacts for every credentialed source
Documentation=https://github.com/amrnet/amrnet/blob/development/infra/aws-etl/README.md
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$(id -un)
WorkingDirectory=$APP_DIR
ExecStart=$APP_DIR/infra/nectar/etl-nightly.sh
# Stage 1 takes tens of minutes per source and there are several.
TimeoutStartSec=21600
Nice=10
IOSchedulingClass=idle
UNIT

sudo tee /etc/systemd/system/amrnet-etl.timer >/dev/null <<'UNIT'
[Unit]
Description=AMRnet: nightly artifact build

[Timer]
OnCalendar=*-*-* 02:30:00
RandomizedDelaySec=1800
Persistent=true

[Install]
WantedBy=timers.target
UNIT

sudo systemctl daemon-reload

# The upstream check is cheap and the curation page is useless without it, so
# it goes on now. The artifact build is left off on purpose: it downloads
# hundreds of thousands of records from upstream every night, and an
# environment that is not serving anyone yet has no reason to do that. Turn it
# on at cutover.
sudo systemctl enable --now amrnet-check-upstream.timer >/dev/null 2>&1
info "amrnet-check-upstream.timer enabled"
info "amrnet-etl.timer installed but NOT enabled (see below)"

step "Done"
systemctl list-timers --no-pager amrnet-\* 2>/dev/null | head -4

cat <<NEXT

    Check upstream now, without writing anything:
      node $APP_DIR/scripts/check-upstream.js --dry-run

    Build one source by hand (styphi is smallest, if it has a credential):
      node $APP_DIR/scripts/etl-run.js --source styphi --out $ARTIFACT_DIR/manual

    Turn the nightly build on, once this environment is serving traffic:
      sudo systemctl enable --now amrnet-etl.timer
NEXT

if [ ${#missing[@]} -gt 0 ]; then
  cat <<WARN

    !! ${#missing[@]} credential(s) missing: ${missing[*]}
       Those sources will be reported as skipped and will not download. Add
       them to $APP_DIR/.env and re-run nothing -- the units read it each time.
WARN
fi
