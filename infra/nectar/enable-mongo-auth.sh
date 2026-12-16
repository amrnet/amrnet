#!/usr/bin/env bash
#
# Turn on authentication for the Nectar MongoDB. Run it ON amrnet-db-1:
#
#   ./enable-mongo-auth.sh
#
# It creates an admin user and an app user, enables authorization and restarts
# mongod. Passwords are generated here and written to a 0600 file on this node;
# they are never printed, so they cannot end up in a terminal log or a
# transcript. Move them into a password manager and delete the file.
#
# Without this the database trusts anything that can reach port 27017, which is
# the whole 10.0.0.0/24 subnet.
#
set -euo pipefail
cd "$(dirname "$0")"
. ./common.sh

require_ubuntu_jammy

ADMIN_USER=amrnet_admin
APP_USER=amrnet_app
CRED_FILE="$HOME/.mongo-credentials"
CONF=/etc/mongod.conf

# Every database the app touches. amrnet_admin holds api_keys, which the app
# writes to, so it needs readWrite like the organism databases.
DBS=(amrnet_admin decoli ecoli kpneumo ngono saureus senterica sentericaints
     shige strepneumo styphi unr)

command -v mongosh >/dev/null || die "mongosh not found — is this the database node?"
[ -w "$CONF" ] || sudo test -w "$CONF" || die "cannot write $CONF"

step "Checking the current state"
if grep -qE '^\s*authorization:\s*enabled' "$CONF"; then
  die "authorization is already enabled in $CONF — nothing to do.
    To rotate the passwords instead, change them with db.changeUserPassword as
    $ADMIN_USER and update the .env on every node."
fi
EXISTING=$(mongosh --quiet --eval 'db.getSiblingDB("admin").getUsers().users.length' 2>/dev/null || echo "?")
[ "$EXISTING" = "0" ] || die "expected no users yet, found '$EXISTING' — stopping rather than guessing"
info "no users, authorization off — as expected"

step "Generating passwords"
# Alphanumeric only: nothing that needs percent-encoding in a connection URI.
# Note the process substitution rather than a pipe into head -- under
# 'set -o pipefail' head closing the pipe makes tr fail with SIGPIPE and takes
# the whole script with it.
gen() {
  local s
  s=$(LC_ALL=C tr -dc 'A-Za-z0-9' < <(head -c 512 /dev/urandom))
  printf '%s' "${s:0:32}"
}
ADMIN_PASS=$(gen); APP_PASS=$(gen)
[ ${#ADMIN_PASS} -eq 32 ] && [ ${#APP_PASS} -eq 32 ] || die "could not generate passwords"

step "Creating the users"
# The passwords reach mongosh on stdin, so they never appear in the process
# list where any other user on the node could read them.
ROLES=$(printf '{role:"readWrite",db:"%s"},' "${DBS[@]}")
mongosh --quiet >/dev/null <<MONGO
db = db.getSiblingDB("admin");
db.createUser({ user: "$ADMIN_USER", pwd: "$ADMIN_PASS",
                roles: [{ role: "root", db: "admin" }] });
db.createUser({ user: "$APP_USER", pwd: "$APP_PASS",
                roles: [ ${ROLES%,} ] });
MONGO
info "$ADMIN_USER (root) and $APP_USER (readWrite on ${#DBS[@]} databases)"

step "Writing the credentials file"
umask 077
PRIVATE_IP="$(private_ip)"
cat > "$CRED_FILE" <<CRED
# AMRnet Nectar MongoDB — created $(date -u '+%Y-%m-%d %H:%M UTC')
# Move these into a password manager and delete this file.
# The app does not read this file; it reads MONGODB_URI from its own .env.

admin_user: $ADMIN_USER
admin_pass: $ADMIN_PASS
app_user:   $APP_USER
app_pass:   $APP_PASS

app_uri:    mongodb://$APP_USER:$APP_PASS@$PRIVATE_IP:27017/?authSource=admin
CRED
chmod 600 "$CRED_FILE"
info "$CRED_FILE (0600)"

step "Enabling authorization"
sudo cp -p "$CONF" "$CONF.bak-$(date +%Y%m%d-%H%M%S)"
if grep -qE '^\s*security:' "$CONF"; then
  sudo sed -i -E '/^\s*security:/a\  authorization: enabled' "$CONF"
else
  printf '\nsecurity:\n  authorization: enabled\n' | sudo tee -a "$CONF" >/dev/null
fi
grep -qE '^\s*authorization:\s*enabled' "$CONF" || die "failed to edit $CONF"

step "Restarting mongod"
sudo systemctl restart mongod
for i in $(seq 1 30); do
  mongosh --quiet --eval 'db.adminCommand({ping:1})' >/dev/null 2>&1 && break
  sleep 1
  [ "$i" = 30 ] && die "mongod did not come back — check 'journalctl -u mongod'"
done

step "Checking authentication is actually enforced"
# An unauthenticated read must now be refused.
if mongosh --quiet --eval 'db.getSiblingDB("styphi").amrnetdb_styphi.countDocuments({})' >/dev/null 2>&1; then
  die "an unauthenticated read still succeeded — authorization is NOT in force"
fi
info "unauthenticated reads are refused"

# The app credential must work.
COUNT=$(mongosh --quiet "mongodb://$APP_USER:$APP_PASS@127.0.0.1:27017/?authSource=admin" \
  --eval 'db.getSiblingDB("styphi").amrnetdb_styphi.countDocuments({})' 2>/dev/null || echo FAILED)
[ "$COUNT" != "FAILED" ] || die "the app credential does not work — fix before the apps restart"
info "the app credential reads styphi: $COUNT documents"

step "Done"
cat <<DONE
    Authentication is on. Every client now needs a credential.

    Next, on each node that talks to the database, replace MONGODB_URI with the
    app_uri from $CRED_FILE and restart the app:

      amrnet-app-1, amrnet-app-2   /opt/amrnet/.env       then pm2 restart amrnet
      amrnet-ops-1                 /opt/amrnet-ops/.env

    Until that is done those nodes cannot read the database.
DONE
