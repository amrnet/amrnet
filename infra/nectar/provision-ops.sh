#!/usr/bin/env bash
# Provision the operations node (amrnet-ops-1, r3.medium).
#
# This is where the download/ETL engine and the backup jobs run, so it needs
# Node and the MongoDB tools but no web server.
#
#   ./provision-ops.sh 10.0.0.214

. "$(dirname "$0")/common.sh"
require_ubuntu_jammy

DB_HOST="${1:-}"
[ -n "$DB_HOST" ] || die "usage: $0 <database-node-private-ip>"
WORK_DIR=/opt/amrnet-ops

step "Installing build tools"
apt_quiet update
apt_quiet install git build-essential curl gnupg ca-certificates

step "Installing Node.js 22"
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
apt_quiet install nodejs
sudo npm install -g n yarn
sudo n 22.8.0
hash -r
info "node: $(node -v)"

step "Installing the MongoDB tools"
curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc |
  sudo gpg --yes -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" |
  sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list >/dev/null
apt_quiet update
apt_quiet install mongodb-database-tools mongodb-mongosh

step "Creating $WORK_DIR"
sudo mkdir -p "$WORK_DIR"
sudo chown "$(id -un):$(id -gn)" "$WORK_DIR"
if [ ! -f "$WORK_DIR/.env" ]; then
  cat > "$WORK_DIR/.env" <<CONF
NODE_ENV=production
MONGODB_URI=mongodb://$DB_HOST:27017/amrnet
CONF
  chmod 600 "$WORK_DIR/.env"
fi

step "Done"
info "mongodump/mongorestore: $(mongodump --version | head -1)"
info "work directory:         $WORK_DIR"
