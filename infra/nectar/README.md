# AMRnet on Nectar

Provisioning for the ARDC Nectar Research Cloud environment, project `amrnet`
(allocation: 5 instances, 28 vCPU, 80 GB RAM, 200 GB volume, 10,500 SU/year).

Production on AWS EC2 is untouched by anything in this directory. The Nectar
environment is built alongside it and only takes traffic at cutover.

## Why Ubuntu 22.04

MongoDB publishes 7.0 packages for jammy but not for noble. Production runs
7.0, so the Nectar nodes stay on 22.04 rather than forcing an unplanned
upgrade to 8.0 in the middle of a migration. Every script refuses to run on
anything else.

## Nodes

| Node           | Flavour    | vCPU / RAM | Private IP   | Floating IP       | Role                           |
|----------------|------------|-----------:|--------------|-------------------|--------------------------------|
| `amrnet-db-1`  | r3.large   |    8 / 32  | `10.0.0.214` | none *            | MongoDB 7.0 on an 80 GB volume |
| `amrnet-app-1` | m3.large   |    8 / 16  | `10.0.0.192` | 130.194.250.251   | Node + nginx                   |
| `amrnet-app-2` | m3.large   |    8 / 16  | `10.0.0.3`   | 130.194.250.222   | Node + nginx                   |
| `amrnet-ops-1` | r3.medium  |    4 / 16  | `10.0.0.40`  | 130.194.250.249   | Download engine, backups       |

\* private, reached through `amrnet-ops-1` — see Network below.

All four run Ubuntu 22.04 (Jammy) in `monash-01`, key pair `amrnet`. Together
they use 28 of the allocation's 28 vCPUs, so a fifth node needs a quota
increase or one of these resized.

`~/.ssh/config` has an entry per node, so `ssh amrnet-app-1` works directly.
`amrnet-db-1` has no public address: its entry carries `ProxyJump amrnet-ops-1`,
so `ssh amrnet-db-1` still works, over the private subnet.

## Network

- `amrnet-net` / `amrnet-subnet` — `10.0.0.0/24`, DHCP, DNS 1.1.1.1
- `amrnet-router` — gateway on the `monash` external network, interface on
  `10.0.0.1`. Outbound traffic leaves through it; inbound needs a floating IP.

Security groups:

| Group          | Ingress                        |
|----------------|--------------------------------|
| `amrnet-web`   | TCP 80, 443 from `0.0.0.0/0`   |
| `amrnet-ssh`   | TCP 22 from `0.0.0.0/0`        |
| `amrnet-mongo` | TCP 27017 from `10.0.0.0/24`   |

Port 22 is open to the internet by choice. Password authentication is off and
`harden.sh` installs fail2ban; see that script for the policy.

The database node has **no floating IP**. It carried one (130.194.251.168)
while it was being built; that address was released back to the pool once the
app and ops nodes were up, and Nectar gives no guarantee of handing the same
one back. Reach the node through `amrnet-ops-1`:

```
ssh amrnet-db-1                      # ProxyJump amrnet-ops-1, see ~/.ssh/config
ssh -J amrnet-ops-1 ubuntu@10.0.0.214 # the same thing, spelled out
```

It holds no web security group and 27017 is reachable from the private subnet
alone. Since `enable-mongo-auth.sh` ran, the subnet is no longer trusted by
itself either: a client needs a credential as well. `amrnet-ops-1` is the way in; if it is
ever rebuilt, give the replacement a floating IP before tearing the old one
down, or there is no route to the database at all.

## Running the scripts

Copy this directory to the node and run the scripts there. They are
idempotent — rerunning one re-applies configuration without destroying data.

```
scp infra/nectar/common.sh infra/nectar/harden.sh infra/nectar/provision-*.sh <node>:~/
ssh <node> 'chmod +x ~/*.sh && ~/harden.sh'
```

`common.sh` is sourced by the others, so it has to travel with them.

Then, per role:

```
./provision-db.sh                 # on amrnet-db-1, default device /dev/vdb
./provision-app.sh 10.0.0.214     # on each app node, pointed at the db
./provision-ops.sh 10.0.0.214     # on the ops node
```

## Authentication

The database requires authentication. `enable-mongo-auth.sh` sets it up, on
`amrnet-db-1`:

```
./enable-mongo-auth.sh
```

It creates two users, switches `authorization: enabled` on in `/etc/mongod.conf`
and restarts mongod:

| User | Roles |
|------|-------|
| `amrnet_admin` | `root` on `admin` |
| `amrnet_app`   | `readWrite` on the 12 application databases |

It generates the passwords itself and writes them to `~/.mongo-credentials`
(0600) on the database node. **They are never printed**, so they cannot end up
in a terminal log or a transcript. Move them into a password manager and delete
the file.

`provision-db.sh` deliberately leaves authentication off — the users have to
exist before it can be switched on — and prints a warning if it is still off
when it finishes.

To put the credential on a node without it passing through a command line:

```
ssh amrnet-db-1 'sed -n "s/^app_uri:[[:space:]]*//p" ~/.mongo-credentials' \
  | ssh amrnet-app-1 './set-mongo-uri.sh'
ssh amrnet-app-1 'cd /opt/amrnet && pm2 restart amrnet --update-env'
```

`set-mongo-uri.sh` reads the URI from stdin, rewrites `MONGODB_URI` (and
`MONGO_URI`, which some scripts read instead) in whichever `.env` the node has,
and backs the old one up.

`amrnet_app` has `readWrite` and nothing more, so it cannot run `serverStatus`,
`listDatabases`, or anything else administrative. Use `amrnet_admin` for those —
including the index work below.

## Deploying the app

`deploy-app.sh` runs on an app node. It checks a branch out into `/opt/amrnet`,
installs, builds the client and starts it under pm2 (with `pm2 startup`, so it
comes back after a reboot).

```
ssh <app-node> '~/deploy-app.sh main'
```

For a branch that is not on origin yet, ship the working tree instead and
build what is there:

```
git archive --format=tar HEAD | ssh <app-node> 'tar -x -C /opt/amrnet'
ssh <app-node> 'SKIP_FETCH=1 ~/deploy-app.sh'
```

`git archive` carries only tracked files, so `.env`, `node_modules` and
`client/build` on the node are left alone. Do not reach for rsync: the copy
shipped with macOS overflows on this exclude list.

## Data


AMRnet keeps one database per organism rather than one database with many
collections:

| Database        | Collection              |
|-----------------|-------------------------|
| `senterica`     | `amrnetdb_senterica`    |
| `decoli`        | `amrnetdb_decoli`       |
| `ecoli`         | `amrnetdb_ecoli`        |
| `shige`         | `amrnetdb_shige`        |
| `kpneumo`       | `amrnetdb_kpneumo`      |
| `sentericaints` | `amrnetdb_ints`         |
| `saureus`       | `amrnetdb_saureus`      |
| `strepneumo`    | `amrnetdb_spneumo`      |
| `ngono`         | `amrnetdb_ngono`        |
| `styphi`        | `amrnetdb_styphi`       |
| `amrnet_admin`  | `api_keys`              |
| `unr`           | `unr`                   |

So a dump covers the whole server, and the restore skips `admin`, `config`
and `local` — those describe the machine the dump came from, not this one.

Taking the archive from production and streaming it straight across, without
writing it to either machine's disk:

```
ssh prod 'mongodump --uri="$MONGODB_URI" --archive --gzip' | ssh amrnet-db-1 'cat > /var/tmp/amrnet-$(date +%F).archive.gz'
```

Then, on the database node:

```
./restore-mongo.sh /var/tmp/amrnet-YYYY-MM-DD.archive.gz
```

`restore-mongo.sh` only reads the archive you give it. Producing that archive
from production is a separate, deliberate step.

## Indexes

`mongorestore` brings production's indexes with the data, but production is
behind what the current code expects — only `kpneumo` carries the full set.
Run the repo's own script rather than creating them by hand.

Several of production's indexes hold a key the script wants but carry an older
name (`COUNTRY_ONLY_1`, `DATE_1`, `dashboard view_1_DATE_1`), and MongoDB
refuses `createIndex` on a key that already has an index under a different
name. `yarn db:indexes` reconciles that itself: it drops an index only when
the key matches one it is about to recreate, so the index comes straight back
under the expected name with the same key and query plans do not change. It is
safe to run twice, and a collection that fails no longer aborts the rest — the
failures are listed at the end and set a non-zero exit code.

You are pointing the script down an SSH tunnel, and `config/db.js` forces
IPv4, so a tunnel that binds only `::1` will silently reach a local mongod
instead of the node you meant. Pass `--expect-host`: the script then reads
`serverStatus` first and refuses to touch anything unless the server really is
that host. Without the flag there is no check.

Run it with the **admin** credential. The indexing itself only needs
`readWrite` on the target databases, but `serverStatus` needs `clusterMonitor`,
so `--expect-host` fails for `amrnet_app` — and it fails closed, creating
nothing. Take `admin_pass` from `~/.mongo-credentials` on the database node.

```
ssh -f -N -L 127.0.0.1:27117:127.0.0.1:27017 amrnet-db-1
ADMIN_URI="mongodb://amrnet_admin:<admin_pass>@127.0.0.1:27117/?authSource=admin&directConnection=true"

MONGODB_URI="$ADMIN_URI" yarn db:indexes --expect-host amrnet-db-1
```

`serverStatus` reports `host:port` here, and a bare expected hostname matches
either shape, so `--expect-host amrnet-db-1` is enough. A run through a tunnel
that landed somewhere else stops with
`Refusing to run: connected to '<host>', expected 'amrnet-db-1'`.

Earlier revisions needed a separate `align-index-names.js` pass here, because
the script aborted on the first legacy name instead of reconciling it. That
script is gone; `scripts/create-indexes.js` does the work, and the index set
lives in `scripts/indexes.js`.

## Ingestion

The ops node runs stages 1 to 4 of the ingestion engine. It is the only node
that holds upstream credentials, and it writes no application data: stage 5
publishes into MongoDB from an artifact, behind the curator sign-in, on the app
side.

On AWS this half is a scheduled container (`infra/aws-etl/`), with artifacts in
S3 and a state machine driving it. Nectar is OpenStack — no container service,
no S3 — so the ops node runs the same CLI directly and keeps artifacts on its
own disk. Nothing about the engine differs; as the AWS README puts it, the
container "adds nothing to what the CLI does".

    ./provision-ingestion.sh [branch]      # install it, default branch development

Two things that script gets right and a hand-rolled install would not:

- `npm install` runs with `--ignore-scripts`. `package.json`'s `install` script
  is `cd client && npm install`, which would pull the entire React client onto a
  node that never serves a page. Only `check-upstream.js` has real dependencies
  (`mongodb`, `dotenv`) — stages 1 to 4 import node builtins and `shared/` and
  nothing else.
- `npm install`, not `npm ci`. `package-lock.json` is gitignored, so it never
  reaches a server and `ci` has nothing to read. The app nodes install the same
  way.

### What runs, and what does not

| Unit | Schedule | State |
|---|---|---|
| `amrnet-check-upstream.timer` | monthly | **enabled** |
| `amrnet-etl.timer` | nightly 02:30 UTC | **installed, off** |

The upstream check is on because the curation page reads "never checked" until
it has run once. It is cheap: a count per source, then a row in
`amrnet_admin.upstream_checks`.

The nightly artifact build is deliberately off. It pulls hundreds of thousands
of records from upstream every night, and an environment that is not serving
anyone has no reason to. Turn it on at cutover:

    sudo systemctl enable --now amrnet-etl.timer

### The side data, and why the first artifacts were empty

Enterobase keeps four things off the strain record, and the engine joins each
one from `/opt/amrnet-ops/data/downloads/<database>/`:

| File | What it carries | Where it comes from |
|---|---|---|
| `hiercc.jsonl` | the HierCC clustering, on the cgMLST ST | `scripts/fetch-hiercc.js` |
| `amr.jsonl` | the AMRFinderPlus calls | `scripts/fetch-amr.js` |
| `pathovar.jsonl` | the Pathovar, which decides `decoli` and the EIEC half of `shige` | a harvest of the web interface |
| `seroped.tsv` | the O and H antigens, behind two map views | a harvest of the web interface |

The first two are fetched from the API and `etl-nightly.sh` refreshes them
before each build. The last two are not on the API at all — see below — and
have to be put there by hand.

Those joins used to live only inside `readDownload`, which is on the older
`scripts/download-genomes.js` path. `scripts/etl-run.js` builds from
`download()` instead, so for it **none of the four ever ran**. The 17 December
artifacts show what that costs: `decoli` selects on the Pathovar, and with
none attached it reported `0 included, 0 excluded` out of 489,016 rows. Every
resistance figure was empty for the same reason, and nothing had a lineage,
because lineages are cut by HC levels.

Both paths now go through one `attachSideData`, which reports what each join
reached; `etl-run` prints those lines and the manifest records them. On the
ecoli download of 17 December:

| Join | Attached | of 489,016 |
|---|---:|---:|
| clustering | 486,976 | 99.6% |
| Pathovar | 187,880 | 38.4% |
| AMR | 484,601 | 99.1% |
| antigens | 469,379 | 96.0% |

Every harvested Pathovar row matched a strain. What the split then produces:

| Collection | Published | Excluded | Before the fix |
|---|---:|---:|---:|
| `ecoli` | 298,715 | 89,749 | 302,416 |
| `decoli` | **97,217** | 31,406 | **0** |
| `shige` | 59,698 | 14,665 | 49,921 |

`ecoli` drops slightly because rows the Pathovar names as `E. albertii`,
`Clade V` or `E. coli - error` are now excluded by the `pathovar-not-ecoli`
rule, and because genomes that belong in `decoli` or `shige` stop being
counted as plain E. coli.

### Where the Pathovar comes from, and why it is still manual

Checked against the live API on 17 December 2026, conclusively:
`/api/v3_0/swagger` lists 19 routes and none serves the Pathovar; no strain's
`sts` list includes the Virulence Profile scheme (0 of 500 sampled);
`AMRdata` is AMR classes only; the `/schemes/` listing holds MLST profiles
alone. **Do not go looking for an API route again.**

It lives in the web interface's Phylotypes panel — experiment `AlternType`,
whose field list is public at `/get_experiment_details?database=ecoli`:
`BFPathovar` (label "Pathovar"), `Stx1`, `Stx2`, `ipaH`, `pInv`, `ST`, `LT`,
`eae`. The endpoint that serves the *values* is only discoverable from a
logged-in session, and `/api/v3_0/login` wants an account username and
password, not the API token. So automating the harvest means an Enterobase
account credential on this node, which is a decision for Louise.

Enterobase publishes the derivation in full at
`enterobase.readthedocs.io/en/latest/pipelines/backend-pipeline-phylotypes.html`.
It splits in two, and only one half is blocked:

- **Shigella species** comes from the HierCC cluster via a published table,
  tried HC400 first then HC1100, HC1500, HC2000, HC2350. AMRnet already
  downloads every HierCC level, so this half needs no new access.
- **Pathotype** needs `Stx1`, `Stx2`, `eae`, `ST`, `LT` and `ipaH`, found by
  BlastFrost against their `virulence_factors.fasta`. None of those six is on
  the API in any form, so this half cannot be reproduced.

### Before publishing, read this

The artifact counts above are **not** directly comparable to what is live, and
the difference is larger than it looks:

| Collection | Live | Of which no pathotype |
|---|---:|---:|
| `decoli` | 371,636 | 256,721 with Pathovar `-` |
| `shige` | 167,888 | 77,668 with `-`, 19,194 EHEC |
| `ecoli` | 339,817 | 233,716 with `-` |

The live `ecoli`, `decoli` and `shige` collections are largely the same
genomes three times over rather than a split: by the definition in
`docs/decoli.rst` — the five pathotypes — most of what is in the live `shige`
does not belong there. The engine's split is the stricter and, on the face of
it, the correct reading, and for the Shigella part the two nearly agree:
59,698 published against roughly 58,800 genuinely Shigella or EIEC in the live
collection. **That a publish would take `decoli` from 371,636 to 97,217 is a
curation decision, not a regression** — but it is Louise's to make, not one to
let through on the strength of these numbers.

Separately, production *flags* genomes that fail curation and keeps them; the
engine *drops* them. Subtract the flag before reading anything into a
remaining difference.

The `styphi` artifact is lower than its live collection by more than the
flagged records alone account for, which has not been chased down. Check it
before publishing that source.

This is what stage 5 being curator-gated is for: a curator is shown what a
publish would do before pressing the button.

### Credentials

| Source | Credential |
|---|---|
| `senterica` | `ENTEROBASE_API_TOKEN` |
| `ecoli` | `ENTEROBASE_ECOLI_API_TOKEN` |
| `kpneumo`, `ngono`, `saureus`, `strepneumo`, `styphi` | `PATHOGENWATCH_API_KEY` |

They live in `/opt/amrnet-ops/.env` and nowhere else in this environment. A
missing one is never a silent unauthenticated request — the engine errors at
the point of use, and the upstream check reports that organism as skipped,
which leaves the curation page saying "never checked" rather than lying.

`ecoli` and `senterica` are Enterobase *databases*, not collections: one
download of `ecoli` feeds `ecoli`, `decoli` and `shige`, which the catalogue
stage splits. Running it per collection would fetch the same rows three times
with no guarantee the three agreed. Ask the code rather than this table:

    node scripts/etl-run.js --list

### Artifacts

    /var/lib/amrnet/artifacts/<source>/<run>/manifest.json
    /var/lib/amrnet/artifacts/<source>/<run>/raw.ndjson.gz
    /var/lib/amrnet/artifacts/<source>/<run>/<collection>.ndjson.gz
    /var/lib/amrnet/artifacts/<source>/latest -> <run>

`latest` is a symlink, so it moves atomically. It is how the next run finds the
previous manifest — `--previous` lets the engine stop early when upstream has
not moved, which is the normal case between nightly runs — and how stage 5
knows what to publish. `etl-nightly.sh` keeps the last five runs per source;
gzipped NDJSON of a whole upstream database adds up.

    ./etl-nightly.sh                 # every source whose credential is present
    ./etl-nightly.sh styphi kpneumo  # named sources only

A source without its credential is skipped by name rather than failing the run,
so one missing token does not stop the others.

## The CDN cache

`www.amrnet.org` and `amrnet.org` are a CloudFront distribution
(`E1YMV7O0R5PBZ`) in front of the application. CloudFront terminates TLS with
an ACM certificate and talks to the origin over plain HTTP (`http-only`), so
the origin needs no certificate of its own. **The cutover is therefore a change
of origin, not a DNS change** -- nothing waits on a TTL, and it reverses by
putting the old hostname back.

Until December 2026 only `/static/*` was cached: everything else was on
`Managed-CachingDisabled`, so every API call reached the origin on every
request. That is now:

| Path | Policy | TTL |
|---|---|---|
| `/api/optimized/*` | `amrnet-api-1h` | 1 h, max 24 h |
| `/api/agg/*` | `amrnet-api-1h` | 1 h, max 24 h |
| `/api/combine/*` | `amrnet-api-1h` | 1 h, max 24 h |
| `/api/get*` | `amrnet-api-1h` | 1 h, max 24 h |
| `/static/*` | `Managed-CachingOptimized` | 24 h |
| everything else | `Managed-CachingDisabled` | not cached |

Warm requests come back in about 0.25 s instead of 0.6-2.4 s.

**Query strings are part of the cache key.** `?dateFrom=`, `?dateTo=`, `?page=`
and `?limit=` all change the response, so a policy that ignored them would
serve one date range's numbers for another. Headers and cookies are *not* in
the key, which is only safe because these routes read neither -- check that
again before adding a path to the list.

These paths are deliberately left uncached, and adding them would be a bug:

- `/api/admin/*` -- authenticated, and curation writes
- `/api/v1/*` -- keyed on the caller's `x-api-key`; a shared cache would serve
  one caller's response to another
- `/api/mongo/*` -- `upload/admin` and `deleteChange` write; `checkForChanges`
  has to be fresh to be worth anything
- `/api-register` -- mints API keys
- `/api/data/*` and `/api/file/*` -- POST routes sit alongside the GETs

The application sends no `Cache-Control` of its own, so these TTLs are what
decides. It does send `ETag`, so once an hour is up CloudFront revalidates and
usually gets a cheap `304` rather than the whole body again.

Responses are gzipped by nginx on the way out (the `compression` middleware in
`server.js` does not fire behind it), which matters more than it sounds: the
kpneumo map is 26.7 MB of JSON and 1.2 MB on the wire.

### Switching the origin

    ./switch-origin.sh --show                 # what is live now
    ./switch-origin.sh origin-1.amrnet.org    # cut over to Nectar
    ./switch-origin.sh --rollback             # back to EC2

The script refuses to change anything unless the name resolves and already
answers 200 on `/api/optimized/summary/styphi`, leaves the origin it switched
away from defined on the distribution (so rolling back never needs a hostname
retyped), and clears the cached API paths afterwards -- otherwise the first
requests come from the edge and prove nothing about the new origin.

**CloudFront will not accept an IP address as an origin name.** It rejects the
update with "The parameter origin name cannot be an IP address", before
applying anything. The Nectar floating IPs have no reverse DNS and Nectar
assigns no hostname, so a record has to exist before the cutover:

| Record | Type | Value |
|---|---|---|
| `origin-1.amrnet.org` | A | `130.194.250.251` |
| `origin-2.amrnet.org` | A | `130.194.250.222` |

`amrnet.org` is at GoDaddy (`ns65`/`ns66.domaincontrol.com`), not Route 53, so
this cannot be done with the AWS credentials here. It follows what the domain
already does: `api.amrnet.org` and `dev.amrnet.org` are plain A records to
server IPs.

The second record is not needed for the cutover. It is there so the idle app
node can later back the first one up through a CloudFront origin group, which
fails over on 5xx and connection errors for GET, HEAD and OPTIONS.

### After a data refresh

An hour of staleness is invisible most of the time -- the data only changes
when the download engine runs -- but new counts should not wait an hour:

    ./invalidate-cdn.sh          # clears the cached API paths
    ./invalidate-cdn.sh --all    # everything, including the static bundle

Put it at the end of whatever reloads the data. AWS allows 1,000 invalidation
paths a month free and this uses four, so per-refresh is fine; in a loop it is
not.
