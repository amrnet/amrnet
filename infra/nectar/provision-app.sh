#!/usr/bin/env bash
# Provision an application node (amrnet-app-1 / amrnet-app-2, m3.large).
#
# Node 22.8.0 (the version package.json pins), pm2 and nginx in front of it.
# The app connects to the database node over the private subnet, so pass that
# node's private address.
#
#   ./provision-app.sh 10.0.0.214

. "$(dirname "$0")/common.sh"
require_ubuntu_jammy

DB_HOST="${1:-}"
[ -n "$DB_HOST" ] || die "usage: $0 <database-node-private-ip>"
APP_DIR=/opt/amrnet
APP_PORT=8080

step "Installing build tools"
apt_quiet update
apt_quiet install git build-essential curl gnupg ca-certificates

step "Installing Node.js 22"
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
apt_quiet install nodejs
info "node: $(node -v)"
# package.json pins 22.8.0 exactly; nodesource ships the latest 22.x. n lets the
# node keep the pinned version without building from source.
sudo npm install -g n pm2 yarn
sudo n 22.8.0
hash -r
info "node after pin: $(node -v)"

step "Installing nginx"
apt_quiet install nginx
sudo tee /etc/nginx/conf.d/amrnet.conf >/dev/null <<CONF
server {
    listen 80;
    server_name _;

    proxy_read_timeout 300s;
    proxy_connect_timeout 60s;
    proxy_send_timeout 300s;
    client_max_body_size 100M;

    gzip on;
    gzip_types application/json text/plain text/css application/javascript;
    gzip_min_length 1000;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
}
CONF
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx

step "Creating $APP_DIR"
sudo mkdir -p "$APP_DIR"
sudo chown "$(id -un):$(id -gn)" "$APP_DIR"

# The connection string lives here rather than in the repo. Fill in the rest of
# the environment (API keys, NODE_ENV) before starting the app.
if [ ! -f "$APP_DIR/.env" ]; then
  cat > "$APP_DIR/.env" <<CONF
NODE_ENV=production
PORT=$APP_PORT
MONGODB_URI=mongodb://$DB_HOST:27017/amrnet
CONF
  chmod 600 "$APP_DIR/.env"
  info "wrote $APP_DIR/.env pointing at $DB_HOST"
fi

step "Checking the database is reachable"
if timeout 5 bash -c "cat < /dev/null > /dev/tcp/$DB_HOST/27017" 2>/dev/null; then
  info "$DB_HOST:27017 answers"
else
  info "WARNING: $DB_HOST:27017 did not answer — check the amrnet-mongo group"
fi

step "Done"
info "nginx: $(systemctl is-active nginx) on port 80 -> 127.0.0.1:$APP_PORT"
info "next:  deploy the build into $APP_DIR, then 'pm2 start server.js --name amrnet'"
