#!/bin/sh
# Run one source and copy the result to the artifact bucket.
#
# The split of work with scripts/etl-run.js is deliberate: the Node side reads
# upstream and writes files, and this side does the object-store plumbing. That
# way the engine stays testable against a temp directory and carries no
# knowledge of which cloud it is running in.
#
# Usage:  etl <source>          (or set ETL_SOURCE)
set -eu

SOURCE="${1:-${ETL_SOURCE:-}}"
if [ -z "$SOURCE" ]; then
  echo "usage: etl <source>   (one of: $(node /opt/amrnet/scripts/etl-run.js --list))" >&2
  exit 64
fi

: "${ETL_BUCKET:?ETL_BUCKET is not set}"

RUN_ID="${ETL_RUN_ID:-$(date -u +%Y-%m-%dT%H%M%SZ)}"
PREFIX="releases/${SOURCE}"
WORK="$(mktemp -d)"
OUT="$WORK/run"
trap 'rm -rf "$WORK"' EXIT

echo "=== $SOURCE · run $RUN_ID ==="

# The previous run's manifest, for the unchanged check. Its absence is a
# legitimate first run, so a failed copy is not a failed job.
PREVIOUS=""
if aws s3 cp "s3://${ETL_BUCKET}/${PREFIX}/latest/manifest.json" "$WORK/previous.json" --only-show-errors 2>/dev/null; then
  PREVIOUS="--previous $WORK/previous.json"
else
  echo "No previous manifest for $SOURCE: this run downloads everything."
fi

# shellcheck disable=SC2086  # $PREVIOUS is either empty or two words, on purpose
node /opt/amrnet/scripts/etl-run.js \
  --source "$SOURCE" \
  --out "$OUT" \
  --run-id "$RUN_ID" \
  ${PREVIOUS} \
  ${ETL_FORCE:+--force}

SKIPPED="$(MANIFEST="$OUT/manifest.json" node --input-type=commonjs \
  -e 'process.stdout.write(require(process.env.MANIFEST).skipped ? "yes" : "no")')"

if [ "$SKIPPED" = "yes" ]; then
  # Keep the skip in the history, out of the way of the real releases, so a
  # curator can tell "nothing new upstream" from "the job never ran".
  aws s3 cp "$OUT/manifest.json" "s3://${ETL_BUCKET}/${PREFIX}/skipped/${RUN_ID}/manifest.json" --only-show-errors
  echo "Nothing new upstream for $SOURCE."
  exit 0
fi

aws s3 sync "$OUT" "s3://${ETL_BUCKET}/${PREFIX}/${RUN_ID}/" --only-show-errors

# latest/ is updated last and on its own. Stage 5 and the next run's unchanged
# check both read it, so it must never point at a half-copied run.
aws s3 cp "$OUT/manifest.json" "s3://${ETL_BUCKET}/${PREFIX}/latest/manifest.json" --only-show-errors

echo "Artifact at s3://${ETL_BUCKET}/${PREFIX}/${RUN_ID}/"
