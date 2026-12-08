#!/bin/sh
# Bring the newest release artifact for each source down to the server that
# publishes it.
#
# Two steps on purpose. `latest/` in the bucket holds only the manifest, so
# this reads the run id out of it and then syncs that run. Copying every run
# into `latest/` as well would double the upload for the sake of saving these
# fifteen lines.
#
# Run it from cron after the pipeline's usual finishing time:
#
#   ETL_BUCKET=amrnet-artifacts AMRNET_ARTIFACT_DIR=/srv/amrnet/artifacts \
#     /opt/amrnet/infra/aws-etl/fetch-latest.sh
#
# Needs AWS credentials that can read the bucket. On the server those should be
# an IAM user with read access to `releases/*` and nothing else: this machine
# publishes, it does not produce.
set -eu

: "${ETL_BUCKET:?ETL_BUCKET is not set}"
: "${AMRNET_ARTIFACT_DIR:?AMRNET_ARTIFACT_DIR is not set}"

ROOT="${AMRNET_ROOT:-/opt/amrnet}"

if [ "$#" -gt 0 ]; then
  SOURCES="$*"
else
  SOURCES="$(node "$ROOT/scripts/etl-run.js" --list | tr -d '[]"' | tr ',' ' ')"
fi

mkdir -p "$AMRNET_ARTIFACT_DIR"

run_id_of() {
  MANIFEST="$1" node --input-type=commonjs -e 'process.stdout.write(require(process.env.MANIFEST).runId || "")'
}

for SOURCE in $SOURCES; do
  DEST="$AMRNET_ARTIFACT_DIR/$SOURCE"
  TMP="$(mktemp -d)"

  if ! aws s3 cp "s3://${ETL_BUCKET}/releases/${SOURCE}/latest/manifest.json" "$TMP/manifest.json" \
    --only-show-errors 2>/dev/null; then
    echo "$SOURCE: nothing published yet"
    rm -rf "$TMP"
    continue
  fi

  RUN_ID="$(run_id_of "$TMP/manifest.json")"
  CURRENT=""
  if [ -f "$DEST/manifest.json" ]; then
    CURRENT="$(run_id_of "$DEST/manifest.json")"
  fi

  if [ -n "$RUN_ID" ] && [ "$RUN_ID" = "$CURRENT" ]; then
    echo "$SOURCE: already at $RUN_ID"
    rm -rf "$TMP"
    continue
  fi

  aws s3 sync "s3://${ETL_BUCKET}/releases/${SOURCE}/${RUN_ID}/" "$TMP/run/" --only-show-errors

  # Swap the finished directory into place rather than syncing over the live
  # one. The curation page reads this while cron writes it, and a directory
  # that is half of one run and half of another would pass the digest check on
  # every file it happened to have.
  rm -rf "$DEST.incoming" "$DEST.old"
  mv "$TMP/run" "$DEST.incoming"
  if [ -d "$DEST" ]; then
    mv "$DEST" "$DEST.old"
  fi
  mv "$DEST.incoming" "$DEST"
  rm -rf "$DEST.old" "$TMP"

  echo "$SOURCE: $RUN_ID"
done
