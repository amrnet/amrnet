#!/usr/bin/env bash
#
# Stand up a second MongoDB on the application host, for development data.
#
# Run this ON the EC2 instance, not from a laptop: it needs sudo. It does not
# touch the production mongod, its data, or its configuration. It creates a
# separate server with its own data directory, its own port and a capped
# cache, so dev data cannot evict production's working set from memory.
#
# Why a second server rather than extra databases in the existing one: the
# application reads its collection names from shared/organismCollections.js,
# which carries no prefix. A second server needs no code change at all — only
# MONGODB_URI pointing at the other port. Prefixed databases inside the
# production server would need the application taught about the prefix.
#
#   sudo bash scripts/mongo-dev-setup.sh
#
set -euo pipefail

DEV_PORT="${DEV_PORT:-27018}"
DEV_DBPATH="${DEV_DBPATH:-/var/lib/mongo-dev}"
DEV_LOGPATH="${DEV_LOGPATH:-/var/log/mongodb/mongod-dev.log}"
DEV_CACHE_GB="${DEV_CACHE_GB:-2}"
# Room for the Enterobase collections (~2.5 GB) with margin for the
# Pathogenwatch ones and for growth.
NEEDED_GB="${NEEDED_GB:-10}"

say() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run with sudo"

command -v mongod >/dev/null || die "mongod is not installed on this host"

# Refuse rather than adopt something already there: a server on this port is
# not necessarily ours, and its data is not ours to reuse.
if ss -lnt 2>/dev/null | grep -q ":${DEV_PORT}\b"; then
  die "something is already listening on port ${DEV_PORT}"
fi
if [ -d "${DEV_DBPATH}" ] && [ -n "$(ls -A "${DEV_DBPATH}" 2>/dev/null)" ]; then
  die "${DEV_DBPATH} already exists and is not empty"
fi

free_gb=$(df -BG --output=avail "$(dirname "${DEV_DBPATH}")" | tail -1 | tr -dc '0-9')
say "free disk on $(dirname "${DEV_DBPATH}"): ${free_gb} GB (want at least ${NEEDED_GB} GB)"
[ "${free_gb}" -ge "${NEEDED_GB}" ] || die "not enough free disk"

total_mb=$(free -m | awk '/^Mem:/ {print $2}')
say "host memory: ${total_mb} MB; dev cache will be capped at ${DEV_CACHE_GB} GB"

# Amazon Linux keeps the data in /var/lib/mongo and runs as 'mongod';
# Debian and Ubuntu use /var/lib/mongodb and 'mongodb'. Take the owner of
# whichever exists rather than guessing, so the dev directory ends up owned
# by the same account that already runs mongod here.
mongo_user=""
for dir in /var/lib/mongo /var/lib/mongodb; do
  if [ -d "${dir}" ]; then
    mongo_user="$(stat -c '%U' "${dir}")"
    break
  fi
done
[ -n "${mongo_user}" ] || mongo_user="$(ps -o user= -C mongod 2>/dev/null | head -1 | tr -d ' ')"
[ -n "${mongo_user}" ] || die "cannot tell which user runs mongod here; set MONGO_USER and rerun"
mongo_user="${MONGO_USER:-${mongo_user}}"
id "${mongo_user}" >/dev/null 2>&1 || die "user '${mongo_user}' does not exist"
say "running the dev server as '${mongo_user}', the same user as production"

install -d -o "${mongo_user}" -g "${mongo_user}" -m 0750 "${DEV_DBPATH}"
install -d -o "${mongo_user}" -g "${mongo_user}" -m 0750 "$(dirname "${DEV_LOGPATH}")"

cat > /etc/mongod-dev.conf <<CONF
# Development MongoDB. Separate from production in every respect: its own
# data directory, its own port, its own log. Bound to loopback, so it is
# reachable only through an SSH tunnel, exactly like production.
storage:
  dbPath: ${DEV_DBPATH}
  wiredTiger:
    engineConfig:
      # Capped so loading dev data cannot push production's working set out
      # of memory. The default would be about half the host's RAM.
      cacheSizeGB: ${DEV_CACHE_GB}
systemLog:
  destination: file
  path: ${DEV_LOGPATH}
  logAppend: true
net:
  port: ${DEV_PORT}
  bindIp: 127.0.0.1
processManagement:
  timeZoneInfo: /usr/share/zoneinfo
CONF

mongod_bin="$(command -v mongod)"
cat > /etc/systemd/system/mongod-dev.service <<UNIT
[Unit]
Description=MongoDB (development data)
After=network-online.target
Wants=network-online.target

[Service]
User=${mongo_user}
Group=${mongo_user}
ExecStart=MONGOD_BIN --config /etc/mongod-dev.conf
# Leave production's limits alone; these apply to this unit only.
LimitFSIZE=infinity
LimitCPU=infinity
LimitAS=infinity
LimitNOFILE=64000
LimitNPROC=64000
LimitMEMLOCK=infinity
TasksMax=infinity
TasksAccounting=false
Restart=on-failure

[Install]
WantedBy=multi-user.target
UNIT

sed -i "s|MONGOD_BIN|${mongod_bin}|" /etc/systemd/system/mongod-dev.service

systemctl daemon-reload
systemctl enable --now mongod-dev

sleep 3
systemctl is-active --quiet mongod-dev || die "mongod-dev did not start; see ${DEV_LOGPATH}"

say ""
say "dev MongoDB is up on 127.0.0.1:${DEV_PORT}"
say "production on 127.0.0.1:27017 was not touched"
say "reach it from a laptop with:"
say "  ssh -L 28018:127.0.0.1:${DEV_PORT} <user>@<this-host>"
