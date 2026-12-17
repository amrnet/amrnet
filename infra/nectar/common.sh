#!/usr/bin/env bash
# Shared helpers for the Nectar provisioning scripts.
# Source this, do not run it:  . "$(dirname "$0")/common.sh"

set -euo pipefail

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
die()  { printf '\n\033[31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
warn() { printf '    \033[33m!! %s\033[0m\n' "$*" >&2; }

require_ubuntu_jammy() {
  [ -r /etc/os-release ] || die "cannot read /etc/os-release"
  # shellcheck disable=SC1091
  . /etc/os-release
  [ "${ID:-}" = "ubuntu" ] || die "this script expects Ubuntu, found '${ID:-unknown}'"
  # MongoDB 7.0 publishes packages for jammy but not for noble. Production runs
  # 7.0, so the Nectar nodes stay on 22.04 until that upgrade is planned.
  [ "${VERSION_CODENAME:-}" = "jammy" ] ||
    die "this script expects Ubuntu 22.04 (jammy), found '${VERSION_CODENAME:-unknown}'"
}

apt_quiet() {
  sudo DEBIAN_FRONTEND=noninteractive apt-get -y -o Dpkg::Use-Pty=0 "$@"
}

# The private subnet of amrnet-net. Services that must not be reachable from the
# internet bind to this node's address inside it.
PRIVATE_CIDR="10.0.0.0/24"

private_ip() {
  # No 'head -1' on the end of the pipeline: under 'set -o pipefail' head
  # closing the pipe can hand the upstream command a SIGPIPE and fail the whole
  # script. awk does the filtering and the picking in one process instead.
  ip -4 -o addr show scope global |
    awk -F'[ /]+' '$4 ~ /^10\.0\.0\./ { print $4; exit }'
}
