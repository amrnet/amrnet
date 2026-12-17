#!/usr/bin/env bash
# Point the CloudFront distribution at a different origin.
#
# This is the cutover, and the way back from it. CloudFront terminates TLS for
# amrnet.org with its own ACM certificate and talks to the origin over plain
# HTTP, so moving between EC2 and Nectar needs no certificate and no DNS change
# for the site itself -- only this one field.
#
#   ./switch-origin.sh origin-1.amrnet.org     # cut over to Nectar
#   ./switch-origin.sh --rollback              # back to the EC2 origin
#   ./switch-origin.sh --show                  # what is live now
#
# CloudFront REFUSES AN IP ADDRESS as an origin name ("The parameter origin
# name cannot be an IP address"), so the Nectar node needs a DNS record first.
# amrnet.org is at GoDaddy, not Route 53, and already does this for other
# hosts: api.amrnet.org and dev.amrnet.org are plain A records to server IPs.
#
# Needs AWS credentials with cloudfront:UpdateDistribution.

set -euo pipefail

ALIAS="${CDN_ALIAS:-www.amrnet.org}"
EC2_ORIGIN_ID="amrnet-ec2"

die() { echo "error: $*" >&2; exit 1; }
command -v aws >/dev/null || die "aws CLI not found"

DIST=$(aws cloudfront list-distributions \
  --query "DistributionList.Items[?contains(Aliases.Items, '$ALIAS')].Id | [0]" --output text)
[ -n "$DIST" ] && [ "$DIST" != "None" ] || die "no distribution serves $ALIAS"

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
aws cloudfront get-distribution-config --id "$DIST" --output json > "$work/cur.json"

show() {
  python3 - "$work/cur.json" <<'PY'
import json, sys
c = json.load(open(sys.argv[1]))['DistributionConfig']
by = {o['Id']: o['DomainName'] for o in c['Origins']['Items']}
t = c['DefaultCacheBehavior']['TargetOriginId']
print(f"  serving from : {t}  ({by.get(t)})")
print(f"  also defined : {[i for i in by if i != t] or 'none'}")
for b in c.get('CacheBehaviors', {}).get('Items', []):
    mark = "" if b['TargetOriginId'] == t else "   <-- DIFFERENT ORIGIN"
    print(f"  {b['PathPattern']:<20} -> {b['TargetOriginId']}{mark}")
PY
}

case "${1:-}" in
  --show) echo "distribution $DIST ($ALIAS)"; show; exit 0 ;;
  --rollback) TARGET_ID="$EC2_ORIGIN_ID"; NEW_HOST="" ;;
  "") die "usage: $0 <origin-hostname> | --rollback | --show" ;;
  -*) die "unknown option: $1" ;;
  *)
    NEW_HOST="$1"
    case "$NEW_HOST" in
      *[0-9].[0-9]*[0-9].[0-9]*[0-9].[0-9]*)
        # Catch the obvious case early with a useful message rather than
        # letting CloudFront reject it after the round trip.
        if printf '%s' "$NEW_HOST" | grep -qE '^[0-9]+(\.[0-9]+){3}$'; then
          die "CloudFront will not accept an IP address as an origin. Create a DNS record pointing at $NEW_HOST and pass the hostname."
        fi ;;
    esac
    # Fail before changing anything if the name does not resolve, or if the
    # host is not actually serving the app.
    getent hosts "$NEW_HOST" >/dev/null 2>&1 || host "$NEW_HOST" >/dev/null 2>&1 ||
      die "$NEW_HOST does not resolve yet"
    code=$(curl -s -o /dev/null --max-time 60 -w '%{http_code}' "http://$NEW_HOST/api/optimized/summary/styphi" || true)
    [ "$code" = "200" ] || die "http://$NEW_HOST/api/optimized/summary/styphi returned $code, not 200"
    TARGET_ID="amrnet-nectar"
    ;;
esac

ETAG=$(python3 -c "import json,sys; print(json.load(open('$work/cur.json'))['ETag'])")

python3 - "$work/cur.json" "$work/new.json" "$TARGET_ID" "$NEW_HOST" <<'PY'
import json, sys, copy
cur, out, target_id, new_host = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
cfg = copy.deepcopy(json.load(open(cur))['DistributionConfig'])
ids = {o['Id'] for o in cfg['Origins']['Items']}

if new_host:
    tmpl = cfg['Origins']['Items'][0]
    origin = {
        "Id": target_id, "DomainName": new_host, "OriginPath": "",
        "CustomHeaders": {"Quantity": 0},
        "CustomOriginConfig": {
            "HTTPPort": 80, "HTTPSPort": 443,
            "OriginProtocolPolicy": "http-only",
            "OriginSslProtocols": {"Quantity": 1, "Items": ["TLSv1.2"]},
            "OriginReadTimeout": 60, "OriginKeepaliveTimeout": 5,
        },
        "ConnectionAttempts": tmpl.get("ConnectionAttempts", 3),
        "ConnectionTimeout": tmpl.get("ConnectionTimeout", 10),
        "OriginShield": {"Enabled": False}, "OriginAccessControlId": "",
    }
    # Replace an existing entry of the same id, otherwise add it. The origin
    # being switched away from is always left defined, so rolling back never
    # needs its hostname retyped.
    items = [o for o in cfg['Origins']['Items'] if o['Id'] != target_id] + [origin]
    cfg['Origins']['Items'] = items
    cfg['Origins']['Quantity'] = len(items)
elif target_id not in ids:
    sys.exit(f"origin '{target_id}' is not defined on this distribution; pass a hostname instead")

cfg['DefaultCacheBehavior']['TargetOriginId'] = target_id
for b in cfg.get('CacheBehaviors', {}).get('Items', []):
    b['TargetOriginId'] = target_id
json.dump(cfg, open(out, 'w'), indent=2)
PY

echo "distribution $DIST ($ALIAS)"
echo "before:"; show
echo
echo "switching every behaviour to '$TARGET_ID'${NEW_HOST:+ ($NEW_HOST)}"
aws cloudfront update-distribution --id "$DIST" \
  --distribution-config "file://$work/new.json" --if-match "$ETAG" \
  --query 'Distribution.Status' --output text | sed 's/^/  status: /'

echo "waiting for the edges (a few minutes)"
aws cloudfront wait distribution-deployed --id "$DIST"
echo "  deployed"

# The cache still holds the old origin's responses. Clearing them is what makes
# the next request actually prove the new origin is serving.
echo "clearing the cached API paths so the new origin is really exercised"
"$(dirname "$0")/invalidate-cdn.sh" >/dev/null && echo "  cleared"

echo
echo "now serving:"; aws cloudfront get-distribution-config --id "$DIST" --output json > "$work/cur.json"; show
echo
echo "check it:  curl -s https://$ALIAS/api/optimized/summary/styphi"
echo "roll back: $0 --rollback"
