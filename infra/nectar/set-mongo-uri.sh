#!/usr/bin/env bash
#
# Replace MONGODB_URI in this node's .env with one read from stdin, so the
# value never appears in a command line, a process list or a terminal log.
# Run it ON an app or ops node, feeding it from the database node:
#
#   ssh amrnet-db-1 'sed -n "s/^app_uri:[[:space:]]*//p" ~/.mongo-credentials' \
#     | ssh amrnet-app-1 './set-mongo-uri.sh'
#
set -euo pipefail

read -r NEW_URI || true
[ -n "${NEW_URI:-}" ] || { echo "ERROR: no URI on stdin" >&2; exit 1; }
case "$NEW_URI" in
  mongodb://*) ;;
  *) echo "ERROR: that does not look like a mongodb:// URI" >&2; exit 1 ;;
esac

changed=0
for f in /opt/amrnet/.env /opt/amrnet-ops/.env; do
  [ -f "$f" ] || continue
  cp -p "$f" "$f.bak-$(date +%Y%m%d-%H%M%S)"
  tmp=$(mktemp); chmod 600 "$tmp"
  # Both names are used in different places; keep them in step.
  awk -v u="$NEW_URI" '
    /^MONGODB_URI=/ { print "MONGODB_URI=" u; seen_a=1; next }
    /^MONGO_URI=/   { print "MONGO_URI=" u;   seen_b=1; next }
    { print }
    END { if (!seen_a) print "MONGODB_URI=" u }
  ' "$f" > "$tmp"
  mv "$tmp" "$f"
  chmod 600 "$f"
  echo "    updated $f"
  changed=1
done
[ "$changed" = 1 ] || { echo "ERROR: found no .env to update" >&2; exit 1; }
