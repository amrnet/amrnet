#!/usr/bin/env bash
# Restore a mongodump archive onto the Nectar database node.
#
# Run this ON the database node, with the archive already copied across. It
# never touches production: it only reads the archive you hand it.
#
# AMRnet keeps one database per organism (senterica, ecoli, kpneumo, ...) plus
# amrnet_admin, so the archive carries many databases. admin and config are
# skipped: they belong to the server the dump came from, not this one.
#
#   ./restore-mongo.sh /var/tmp/amrnet-2026-12-14.archive.gz

. "$(dirname "$0")/common.sh"

ARCHIVE="${1:-}"
[ -n "$ARCHIVE" ] || die "usage: $0 <archive.gz>"
[ -r "$ARCHIVE" ] || die "cannot read $ARCHIVE"

step "Checking mongod"
systemctl is-active --quiet mongod || die "mongod is not running"
info "archive: $(du -h "$ARCHIVE" | cut -f1)"

step "Restoring"
# --drop replaces each collection as it arrives; without it a restore into a
# database that already holds data merges the two silently.
time mongorestore \
  --host 127.0.0.1:27017 \
  --archive="$ARCHIVE" \
  --gzip \
  --drop \
  --numParallelCollections=4 \
  --nsExclude='admin.*' \
  --nsExclude='config.*' \
  --nsExclude='local.*'

step "Counting what landed"
mongosh --quiet --eval '
  const skip = ["admin", "config", "local"];
  let grand = 0;
  db.adminCommand({listDatabases: 1}).databases.forEach(d => {
    if (skip.includes(d.name)) return;
    const x = db.getSiblingDB(d.name);
    x.getCollectionNames().sort().forEach(c => {
      const n = x[c].countDocuments({});
      grand += n;
      print("    " + (d.name + "." + c).padEnd(40) + String(n).padStart(10));
    });
  });
  print("    " + "".padEnd(40, "-") + "----------");
  print("    " + "total documents".padEnd(40) + String(grand).padStart(10));
'

step "Next"
info "run 'yarn db:indexes --expect-host $(hostname)' against this node before it serves traffic"
