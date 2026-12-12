# AMRnet ingestion on AWS

Stages 1 to 4 of the ingestion engine, as a nightly managed pipeline. Stage 5 is
not here.

## Why the split is here and not somewhere else

The engine already has the seam: stages 1 to 4 read upstream and decide things,
and only stage 5 writes to MongoDB. `engine/publish/index.js` says so in the
first line of its own docstring, and it is why a curator can be shown exactly
what a publish will do before pressing the button.

So the expensive, flaky, credential-bearing half runs here:

| Stage       | Runs on | Why                                                                                                        |
| ----------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| 1 download  | AWS     | Tens of minutes, fails because of upstream, and holds all three API tokens.                                |
| 3 harmonise | AWS     | Pure. Produces a deterministic result that can be reviewed before anything is published.                   |
| 4 catalogue | AWS     | Pure, and needs stage 3's output in the same process.                                                      |
| artifact    | S3      | Versioned NDJSON plus a manifest. What the curator reviews and what makes a published figure reproducible. |
| 5 publish   | server  | Writes with `$out` next to the database, behind the curator sign-in.                                       |

`publish()` already takes an `artifact` argument documented as "object-store key
of the raw download", so the S3 key lands in the release history without
changing anything in the engine.

## What is in here

| File                 | What it is                                                                      |
| -------------------- | ------------------------------------------------------------------------------- |
| `Dockerfile`         | The task image. No dependency install: stages 1 to 4 import only node builtins. |
| `entrypoint.sh`      | Runs one source and copies the artifact up. All the object-store plumbing.      |
| `infrastructure.yml` | Bucket, cluster, task, state machine, schedule and failure alarm.               |
| `fetch-latest.sh`    | Runs on the AMRnet server: brings the newest run down for stage 5.              |

The state machine definition is inline in `infrastructure.yml` rather than in a
file of its own, so there is one copy of it and nothing to drift.

## The unit of work is a source, not an organism

Seven sources cover all ten collections:

```
ecoli  kpneumo  ngono  saureus  senterica  strepneumo  styphi
```

`ecoli` and `senterica` are Enterobase _databases_. One download of `ecoli`
feeds `ecoli`, `decoli` and `shige`, which the catalogue stage splits — running
it per collection would fetch the same rows three times and give the three
results no guarantee of agreeing. Ask the code rather than this table:

```bash
node scripts/etl-run.js --list
```

That list has to match the `Sources` parameter in the template.

## Running it without any of this

The container adds nothing to what the CLI does. To reproduce a run locally:

```bash
node scripts/etl-run.js --source kpneumo --out /tmp/run
```

With `PATHOGENWATCH_API_KEY` in `.env`, that writes `/tmp/run/manifest.json`,
`raw.ndjson.gz` and `kpneumo.ndjson.gz` — the same artifact the pipeline
produces, which is what makes the pipeline debuggable.

## Deploying

1. **Create the three secrets yourself**, so no token passes through a template,
   a parameter or a shell history:

```bash
aws secretsmanager create-secret --name amrnet/pathogenwatch-api-key --secret-string "..."
```

Repeat for `amrnet/enterobase-token` and `amrnet/enterobase-ecoli-token`. These
replace the keys that currently sit in a `.env` on a VM; `.env.example` notes
that the Pathogenwatch one needs rotating, and this is the moment to do it.

2. **Build and push the image.** Build context is the repository root, because
   the image copies `engine/`, `shared/` and `scripts/etl-run.js`:

```bash
docker build -f infra/aws-etl/Dockerfile -t amrnet-etl:$(git rev-parse --short HEAD) .
```

Tag with the commit, not `latest`: a release that cannot be traced to a commit
cannot be reproduced.

3. **Deploy the stack:**

```bash
aws cloudformation deploy --stack-name amrnet-etl --template-file infra/aws-etl/infrastructure.yml --capabilities CAPABILITY_IAM --parameter-overrides ImageUri=... VpcId=... Subnets=... NotifyEmail=... PathogenwatchSecretArn=... EnterobaseSecretArn=... EnterobaseEcoliSecretArn=...
```

4. **Confirm the SNS email subscription.** Until someone clicks it the failure
   alarm is decoration.

5. **Run one source by hand before trusting the schedule:**

```bash
aws stepfunctions start-execution --state-machine-arn <StateMachineArn> --input '{"sources":["styphi"]}'
```

`styphi` first: it is the smallest source, so a wiring mistake costs a minute
instead of an hour.

## What the artifact looks like

```
s3://<bucket>/releases/<source>/<runId>/manifest.json
s3://<bucket>/releases/<source>/<runId>/raw.ndjson.gz
s3://<bucket>/releases/<source>/<runId>/<collection>.ndjson.gz
s3://<bucket>/releases/<source>/latest/manifest.json
s3://<bucket>/releases/<source>/skipped/<runId>/manifest.json
```

`latest/` is copied last and on its own, so it never points at a half-copied
run. Both stage 5 and the next run's unchanged check read it.

The manifest's `sha256` digests are of the _uncompressed_ lines, so they
describe the data rather than the gzip settings, and stage 5 can say that what
it loaded is what the curator approved.

`raw.ndjson.gz` holds every row as downloaded, including the ones harmonisation
excluded. That is the point: an exclusion stays an auditable decision instead of
data nobody can get back.

## The cheap first step, and its limit

A run calls `countUpstream()` before downloading anything — one request, no
genome data, which is exactly what the engine separated that function for. If
the count matches the previous run's, the task stops and records a skip.

The limit is written into the manifest rather than hidden: an Enterobase count
covers a whole database and comes back flagged `approximate`, so for `ecoli` and
`senterica` an unchanged count means _probably_ nothing new. When that matters,
`--force` (or `ETL_FORCE=1`) downloads regardless.

A skip is still recorded, under `skipped/`, because a curator has to be able to
tell "nothing new upstream" from "the job never ran".

## Decisions worth knowing about

- **No Lambda.** The count was going to be a Lambda so the state machine could
  branch before spending anything. It is one Fargate start either way, and a
  Lambda means a second build with a second dependency tree. The check moved
  inside the task instead.
- **`MaxConcurrency: 3`.** These are other people's research databases. Seven
  parallel downloads would be rude and is not faster for us in any way that
  matters.
- **Retries are safe.** A download writes nothing anywhere until it finishes, so
  a retry costs time and nothing else. Two attempts, five minutes apart.
- **One source failing does not hide the others.** The Map catches, reports
  which source failed over SNS, and then fails the execution. A green run means
  seven artifacts.
- **No `node_modules` in the image.** Not an optimisation — `engine/download`,
  `engine/harmonise` and `engine/catalogue` genuinely import nothing but `node:`
  builtins and two files from `shared/`. Note that the root `package.json` has
  an `install` script that builds the client, so an `npm ci` here would need
  `--ignore-scripts`. There is no `npm ci` here.

## Publishing: the other end

On the AMRnet server, `fetch-latest.sh` syncs the newest run for each source
into `AMRNET_ARTIFACT_DIR`, one directory per source:

```
<AMRNET_ARTIFACT_DIR>/<source>/manifest.json
<AMRNET_ARTIFACT_DIR>/<source>/<collection>.ndjson.gz
```

The curation dashboard reads those manifests for its "ready to publish" figures
and for the breakdown of what is being held back. When a curator presses
Publish, `engine/artifact/load.js` re-reads the collection's file, hashes the
uncompressed lines and compares the result against the manifest before a single
row reaches MongoDB. A truncated sync fails there instead of becoming a release
with genomes missing from it: `$out` is atomic, but a wrong input is still wrong
atomically.

Three guards worth knowing about:

- **The page names the run it was showing.** `POST /:organism/publish` takes a
  `runId` and refuses with a 409 if the server now holds a different one. The
  sync runs nightly and a dashboard tab can be open for a long time.
- **The row count is checked as well as the digest.** A manifest and a file that
  describe different runs can still agree on the digest of the one file that was
  compared; disagreeing counts catch that.
- **The sync swaps directories rather than writing over the live one.** Cron
  writes while the dashboard reads, and a directory holding half of one run and
  half of another would pass the digest check on every file it happened to have.

The key recorded against the release is the raw download, not the catalogued
file: `releases/<source>/<runId>/raw.ndjson.gz`. That is what you would re-run
from, and it is what `publish()` already documented its `artifact` argument to
mean.

## What is still missing

- Nothing prunes `releases/<source>/` beyond the bucket's 90-day rule on
  non-current versions. How many releases to keep is a curator's decision;
  `KEEP_VERSIONS` in `engine/publish/index.js` is 2 for the database copies.
- The server reads the artifact from a local directory, so the sync has to have
  run. There is no on-demand fetch at publish time, which would need AWS
  credentials in the request path.
