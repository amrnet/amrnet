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

| Node           | Flavour    | vCPU / RAM | Role                             |
|----------------|------------|-----------:|----------------------------------|
| `amrnet-db-1`  | r3.large   |    8 / 32  | MongoDB 7.0 on an 80 GB volume   |
| `amrnet-app-1` | m3.large   |    8 / 16  | Node + nginx                     |
| `amrnet-app-2` | m3.large   |    8 / 16  | Node + nginx                     |
| `amrnet-ops-1` | r3.medium  |    4 / 16  | Download engine, backups         |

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

The database node carries a floating IP **only while it is being built**. It
holds no web security group, and 27017 is reachable from the private subnet
alone, so the database is never exposed. Release the floating IP at cutover.

## Running the scripts

Copy this directory to the node and run the scripts there. They are
idempotent — rerunning one re-applies configuration without destroying data.

```
scp -r infra/nectar <node>:~/
ssh <node> 'cd ~/nectar && ./harden.sh'
```

Then, per role:

```
./provision-db.sh                 # on amrnet-db-1, default device /dev/vdb
./provision-app.sh 10.0.0.214     # on each app node, pointed at the db
./provision-ops.sh 10.0.0.214     # on the ops node
```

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

`yarn db:indexes` will not run against a restored copy as it stands. Several
of production's indexes hold a key the script wants but carry an older name
(`COUNTRY_ONLY_1`, `DATE_1`, `dashboard view_1_DATE_1`), and MongoDB refuses
`createIndex` on a key that already has an index under a different name. The
script aborts on the first one. It would fail the same way against production
itself.

`align-index-names.js` clears that. It drops an index only when the key
matches one the script will recreate exactly, so the index comes straight
back under the expected name with the same key and query plans do not change.

```
ssh -f -N -L 127.0.0.1:27117:127.0.0.1:27017 amrnet-db-1

# list without changing anything
mongosh "mongodb://127.0.0.1:27117/?directConnection=true" \
  --eval 'const APPLY = false' --file infra/nectar/align-index-names.js

# then drop, then recreate under the expected names
mongosh "mongodb://127.0.0.1:27117/?directConnection=true" \
  --file infra/nectar/align-index-names.js
MONGODB_URI="mongodb://127.0.0.1:27117/?directConnection=true" yarn db:indexes
```

`align-index-names.js` refuses to run unless `db.serverStatus().host` is
`amrnet-db-1`, and its target list mirrors `scripts/create-indexes.js` — keep
the two in step.

Check the tunnel reaches the node you meant before running anything through
it — `db.serverStatus().host` should say `amrnet-db-1`. `config/db.js` forces
IPv4, so a tunnel that binds only `::1` will silently reach a local mongod
instead.
