#!/usr/bin/env bash
#
# Open an SSH tunnel to the MongoDB servers on the application host.
#
# Both servers are bound to loopback there, so this is the only way to reach
# them. The tunnel lives as long as this command runs: close it and the
# forwarded ports go away.
#
#   scripts/mongo-tunnel.sh ec2-user@my-host.compute.amazonaws.com
#   AMRNET_SSH_KEY=~/.ssh/amrnet.pem scripts/mongo-tunnel.sh ubuntu@10.0.0.4
#
# Local ports deliberately avoid 27017: a developer usually has their own
# MongoDB there, and a tunnel that silently loses to it is worse than one
# that refuses to start.
#
#   localhost:28017  ->  production   (read-only work; it is the live data)
#   localhost:28018  ->  development  (created by scripts/mongo-dev-setup.sh)
#
set -euo pipefail

LOCAL_PROD_PORT="${LOCAL_PROD_PORT:-28017}"
LOCAL_DEV_PORT="${LOCAL_DEV_PORT:-28018}"
REMOTE_PROD_PORT="${REMOTE_PROD_PORT:-27017}"
REMOTE_DEV_PORT="${REMOTE_DEV_PORT:-27018}"

die() { printf 'error: %s\n' "$*" >&2; exit 1; }

target="${1:-${AMRNET_SSH_TARGET:-}}"
[ -n "${target}" ] || die "give the host: scripts/mongo-tunnel.sh <user>@<host>  (or set AMRNET_SSH_TARGET)"

# The documented command carries a <host> placeholder, and pasting it as-is
# is a parse error in zsh rather than anything that explains itself.
case "${target}" in
  *'<'*|*'>'*) die "'${target}' still has a placeholder in it — put the real address there" ;;
  *@*) : ;;
  *) die "'${target}' has no user: write it as <user>@<host>" ;;
esac

for port in "${LOCAL_PROD_PORT}" "${LOCAL_DEV_PORT}"; do
  if lsof -nP -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1; then
    die "local port ${port} is already in use; stop what is on it first"
  fi
done

key_args=()
[ -n "${AMRNET_SSH_KEY:-}" ] && key_args=(-i "${AMRNET_SSH_KEY}")

printf 'tunnelling to %s\n' "${target}"
printf '  localhost:%s -> production  (live data: read it, do not write it)\n' "${LOCAL_PROD_PORT}"
printf '  localhost:%s -> development\n' "${LOCAL_DEV_PORT}"
printf 'leave this running; Ctrl-C closes the tunnel\n\n'

# -N: no remote command, this is a tunnel only.
# ExitOnForwardFailure: fail loudly if a port cannot be forwarded, rather
# than appearing to work while nothing is listening.
exec ssh -N \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  "${key_args[@]}" \
  -L "${LOCAL_PROD_PORT}:127.0.0.1:${REMOTE_PROD_PORT}" \
  -L "${LOCAL_DEV_PORT}:127.0.0.1:${REMOTE_DEV_PORT}" \
  "${target}"
