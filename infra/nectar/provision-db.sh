#!/usr/bin/env bash
# Provision the database node (amrnet-db-1, r3.large, Ubuntu 22.04).
#
# Puts MongoDB 7.0 on the 80 GB Cinder volume and binds it to the private
# subnet only. The amrnet-mongo security group already restricts 27017 to
# 10.0.0.0/24, so the port is never reachable from the internet.
#
#   ./provision-db.sh [data-device]        # default /dev/vdb

. "$(dirname "$0")/common.sh"
require_ubuntu_jammy

DEVICE="${1:-/dev/vdb}"
MOUNT=/var/lib/mongodb
PRIVATE_IP="$(private_ip)" || true
[ -n "${PRIVATE_IP:-}" ] || die "no address found in $PRIVATE_CIDR; is this node on amrnet-net?"

step "Preparing the data volume at $DEVICE"
[ -b "$DEVICE" ] || die "$DEVICE is not a block device; check the volume is attached"
if sudo blkid "$DEVICE" >/dev/null 2>&1; then
  info "$DEVICE already carries a filesystem, leaving it alone"
else
  # XFS is what MongoDB recommends for WiredTiger.
  apt_quiet update
  apt_quiet install xfsprogs
  sudo mkfs.xfs "$DEVICE"
  info "formatted $DEVICE as XFS"
fi

UUID="$(sudo blkid -s UUID -o value "$DEVICE")"
sudo mkdir -p "$MOUNT"
if ! grep -q "$UUID" /etc/fstab; then
  echo "UUID=$UUID $MOUNT xfs defaults,noatime 0 2" | sudo tee -a /etc/fstab >/dev/null
  info "added $MOUNT to /etc/fstab"
fi
mountpoint -q "$MOUNT" || sudo mount "$MOUNT"
info "$MOUNT: $(df -h --output=size,avail "$MOUNT" | tail -1 | tr -s ' ')"

step "Installing MongoDB 7.0"
apt_quiet update
apt_quiet install curl gnupg
curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc |
  sudo gpg --yes -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" |
  sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list >/dev/null
apt_quiet update
apt_quiet install mongodb-org mongodb-database-tools

step "Configuring mongod"
sudo chown -R mongodb:mongodb "$MOUNT"
# r3.large has 32 GB of RAM. Leave headroom for the filesystem cache and the
# restore tooling rather than taking the (RAM-1)/2 default.
sudo tee /etc/mongod.conf >/dev/null <<CONF
storage:
  dbPath: $MOUNT
  wiredTiger:
    engineConfig:
      cacheSizeGB: 14

systemLog:
  destination: file
  logAppend: true
  path: /var/log/mongodb/mongod.log

net:
  port: 27017
  bindIp: 127.0.0.1,$PRIVATE_IP

processManagement:
  timeZoneInfo: /usr/share/zoneinfo
CONF

step "Disabling transparent huge pages"
# WiredTiger asks for this; without it mongod logs a startup warning and the
# allocator behaves badly under load.
sudo tee /etc/systemd/system/disable-thp.service >/dev/null <<'CONF'
[Unit]
Description=Disable transparent huge pages for MongoDB
Before=mongod.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c "echo never > /sys/kernel/mm/transparent_hugepage/enabled"
ExecStart=/bin/sh -c "echo never > /sys/kernel/mm/transparent_hugepage/defrag"

[Install]
WantedBy=basic.target
CONF
sudo systemctl daemon-reload
sudo systemctl enable --now disable-thp

step "Starting mongod"
sudo systemctl enable mongod
sudo systemctl restart mongod
sleep 5

step "Done"
info "mongod:    $(systemctl is-active mongod)"
info "listening: $PRIVATE_IP:27017 and 127.0.0.1:27017"
info "dbPath:    $MOUNT"
mongosh --quiet --eval 'db.version()' 2>/dev/null | sed 's/^/    version:   /' || true

# This script deliberately leaves authorization off: the users have to be
# created before it can be switched on. Do not stop here.
if ! grep -qE '^\s*authorization:\s*enabled' /etc/mongod.conf; then
  cat <<'WARN'

    !! AUTHENTICATION IS NOT ON YET.
       Anything that can reach port 27017 -- the whole 10.0.0.0/24 subnet --
       can read and write this database. Run ./enable-mongo-auth.sh next, then
       put the app_uri it writes into the .env on every node.
WARN
fi
