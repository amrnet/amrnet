#!/usr/bin/env bash
# Build a release artifact for every source that has its credential.
#
# This is what amrnet-etl.service runs. It is stages 1 to 4 only: it reads
# upstream, writes files, and touches no database. Stage 5 publishes from the
# artifact, behind the curator sign-in, on the node that owns the database.
#
#   ./etl-nightly.sh                 # every credentialed source
#   ./etl-nightly.sh styphi kpneumo  # named sources only
#
# A source whose credential is absent is skipped with a line saying so, not
# attempted. The engine would error at the point of use anyway -- this just
# makes the log readable and keeps one missing token from failing the run.

set -euo pipefail

APP_DIR="${AMRNET_APP_DIR:-/opt/amrnet-ops}"
ARTIFACT_DIR="${AMRNET_ARTIFACT_DIR:-/var/lib/amrnet/artifacts}"
KEEP_RUNS="${AMRNET_KEEP_RUNS:-5}"

# A build holds every row at once -- 489,016 strains for ecoli -- and now the
# side data with them: 424,607 HierCC entries, 505,683 AMR records, 187,880
# Pathovars and 469,379 antigen pairs. Node's default heap is a quarter of
# RAM, which is under 4 GB on a 15 GB node and not enough for that. Set here
# rather than in the engine: the figure belongs to the machine, not the code.
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"

cd "$APP_DIR"
set -a; . ./.env; set +a

# Which credential each source needs. senterica and ecoli are Enterobase
# databases; everything else comes from Pathogenwatch. engine/download/config.js
# is the authority for this -- keep them in step.
credential_for() {
  case "$1" in
    senterica) echo ENTEROBASE_API_TOKEN ;;
    ecoli)     echo ENTEROBASE_ECOLI_API_TOKEN ;;
    *)         echo PATHOGENWATCH_API_KEY ;;
  esac
}

if [ $# -gt 0 ]; then
  sources=("$@")
else
  # Ask the code, not a hard-coded list.
  mapfile -t sources < <(node scripts/etl-run.js --list | tr -d '[]"' | tr ',' '\n')
fi

# Enterobase keeps four things off the strain record, and the engine joins
# them from data/downloads/<database>/. Two are fetched from the API and are
# refreshed here; two are harvests from the web interface that nothing can
# fetch yet, so their absence is reported and the run goes on.
#
# fetch-hiercc needs the strain list to know which cgMLST STs to ask for, and
# it reads that from rows.jsonl. The ETL path does not write one -- it writes
# raw.ndjson.gz into the artifact -- so the previous run's raw file is expanded
# into one here. It is kept rather than deleted: 770 MB on a 30 GB disk buys a
# rows.jsonl that scripts/check-split.js can read, which is the two-minute way
# to see what a split would produce without an hour of downloading.
#
# The clustering therefore covers everything up to the last run rather than
# tonight's handful of new strains, which is what a resumable cache does
# anyway: tonight's new STs are fetched tomorrow.
refresh_side_data() {
  local database="$1" previous_raw="$ARTIFACT_DIR/$database/latest/raw.ndjson.gz"
  local dir="$APP_DIR/data/downloads/$database"
  mkdir -p "$dir"

  for harvest in pathovar.jsonl seroped.tsv; do
    [ -s "$dir/$harvest" ] || printf '  no %s/%s -- see infra/nectar/README.md\n' "$database" "$harvest"
  done

  printf '  %s: AMR calls\n' "$database"
  node scripts/fetch-amr.js "$database" >/dev/null || return 1

  if [ ! -s "$previous_raw" ]; then
    printf '  %s: no previous raw file, so no HierCC this run\n' "$database"
    return 0
  fi
  printf '  %s: HierCC\n' "$database"
  gunzip -c "$previous_raw" > "$dir/rows.jsonl"
  node scripts/fetch-hiercc.js --only "$database" >/dev/null || return 1
}

stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
ran=0; skipped=0; failed=0

for source in "${sources[@]}"; do
  [ -n "$source" ] || continue
  var=$(credential_for "$source")
  if [ -z "${!var:-}" ]; then
    printf 'skip %s: %s is not set\n' "$source" "$var"
    skipped=$((skipped + 1))
    continue
  fi

  out="$ARTIFACT_DIR/$source/$stamp"
  previous="$ARTIFACT_DIR/$source/latest/manifest.json"
  mkdir -p "$out"

  # --previous lets the engine stop early when upstream has not moved, which is
  # the common case between nightly runs.
  args=(--source "$source" --out "$out")
  [ -f "$previous" ] && args+=(--previous "$previous")

  printf '\n=== %s -> %s\n' "$source" "$out"

  # Only the Enterobase databases have side data. A failure here is not fatal:
  # a build with yesterday's clustering beats no build at all, and the manifest
  # records what each join reached either way.
  case "$source" in
    senterica | ecoli) refresh_side_data "$source" || printf '  %s: side data refresh failed\n' "$source" >&2 ;;
  esac

  if node scripts/etl-run.js "${args[@]}"; then
    # 'latest' is how the next run finds the previous manifest, and how stage 5
    # knows what to publish. A symlink, so it is atomic and costs no disk.
    ln -sfn "$out" "$ARTIFACT_DIR/$source/latest.tmp"
    mv -Tf "$ARTIFACT_DIR/$source/latest.tmp" "$ARTIFACT_DIR/$source/latest"
    ran=$((ran + 1))
  else
    printf 'FAILED %s\n' "$source" >&2
    # Do not leave a half-written directory looking like a real run.
    rm -rf "$out"
    failed=$((failed + 1))
  fi

  # Keep the last few runs per source. Artifacts are gzipped NDJSON of the
  # whole upstream database and they add up fast.
  if [ -d "$ARTIFACT_DIR/$source" ]; then
    # shellcheck disable=SC2012
    ls -1dt "$ARTIFACT_DIR/$source"/*/ 2>/dev/null | tail -n +$((KEEP_RUNS + 1)) | while read -r old; do
      case "$old" in *"/latest/") continue ;; esac
      rm -rf "$old"
    done
  fi
done

printf '\n%s ran, %s skipped, %s failed\n' "$ran" "$skipped" "$failed"
[ "$failed" -eq 0 ]
