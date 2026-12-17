#!/usr/bin/env bash
# Clear the CloudFront cache for the AMRnet API.
#
# The API paths are cached for an hour (cache policy amrnet-api-1h). The data
# only changes when the download engine runs, so an hour of staleness is
# normally invisible -- but after a data refresh the new counts should show up
# at once rather than an hour later. Run this then.
#
#   ./invalidate-cdn.sh            # clear the cached API paths
#   ./invalidate-cdn.sh --all      # everything, including the static bundle
#
# Needs AWS credentials with cloudfront:CreateInvalidation.
#
# Note on cost: AWS gives 1,000 invalidation paths a month free, and each
# pattern below counts as one path per invalidation. Running this on every
# data refresh is far below that. Do not put it in a loop.

set -euo pipefail

ALIAS="${CDN_ALIAS:-www.amrnet.org}"

command -v aws >/dev/null || { echo "aws CLI not found" >&2; exit 1; }

if [ "${1:-}" = "--all" ]; then
  PATHS=("/*")
elif [ $# -gt 0 ]; then
  echo "usage: $0 [--all]" >&2; exit 1
else
  # Only the paths that are actually cached. Everything else is on
  # CachingDisabled, so invalidating it would be a no-op that still costs a path.
  PATHS=("/api/optimized/*" "/api/agg/*" "/api/combine/*" "/api/get*")
fi

DIST=$(aws cloudfront list-distributions \
  --query "DistributionList.Items[?contains(Aliases.Items, '$ALIAS')].Id | [0]" \
  --output text)
[ -n "$DIST" ] && [ "$DIST" != "None" ] || { echo "no distribution serves $ALIAS" >&2; exit 1; }

echo "distribution $DIST ($ALIAS)"
printf 'clearing:\n'; printf '  %s\n' "${PATHS[@]}"

ID=$(aws cloudfront create-invalidation \
  --distribution-id "$DIST" \
  --paths "${PATHS[@]}" \
  --query 'Invalidation.Id' --output text)

echo "invalidation $ID created; waiting for it to complete"
aws cloudfront wait invalidation-completed --distribution-id "$DIST" --id "$ID"
echo "done - the next request for each path will be served from the origin"
