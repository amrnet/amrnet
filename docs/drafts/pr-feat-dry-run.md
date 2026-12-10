# Pull request description — feat/dry-run → development

GitHub refused to create the pull request four times (empty response to
POST /pulls while reads worked and its status page was green), so this is
the description, ready to paste into:

    https://github.com/amrnet/amrnet/compare/development...feat/dry-run?expand=1

---

Everything from the ingestion-engine work since #497 and #499 were merged, so
this is the engine's current state rather than a single change.

## Data corrections

- **Pathogenwatch writes dates and countries under more than one name.** The
  column map read only `Date` and `Country`. `Collection date` holds a
  parseable date for 37,705 genomes the date rule was excluding, and a
  lower-case `country` names a country for 696 more — mostly the places this
  project exists for: Zambia 256, Ethiopia 95, Nigeria 83, Pakistan 67, Rwanda
  20, Malawi 15, The Gambia 8. `date-invalid` for K. pneumoniae fell from
  71,524 to 32,265.
- **A date may be slash-separated.** 1,020 of the 1,097 K. pneumoniae genomes
  rejected for an unreadable date were written `2015/03/14`. A range such as
  `2015/2016` still fails, as it should.
- **Enterobase's `(predicted)` marker is dropped from the serovar**, wherever it
  appears and in either case. It split the Salmonella filter into near
  duplicates across 113,991 rows: Enteritidis 85,107 → 117,736, Typhimurium
  49,192 → 60,990, Paratyphi A three entries → one.
- **A serovar whose callers disagree is excluded** — `Kentucky (Predicted)
  (NCBI prediction Infantis)` and two like it.

## Rules for the curated collections

styphi and ngono are curated and are not reloaded here. The rules are made
correct for whenever someone does reload them.

- **The MLST rule would have emptied the Typhi collection.** S. Typhi is the one
  collection grouped by its Genotyphi genotype rather than an ST, and the Typhi
  metadata spells its sequence type `MLST ST (EnteroBase)` — there is no column
  called `ST`. A reload would have found no ST in any of the 14,100 genomes.
  Typhi now answers to `genotype-blank` instead.
- **The N. gonorrhoeae curation protocol is implemented**, from the notebook it
  was carried out in: `study-too-small`, `literature-missing`, `st-unresolved`
  and `ngmast-missing`, all scoped to ngono. Checked against the 29,365 genomes
  of the curated collection, which still carries its `dashboard view` field:
  the rules reproduce 3,019 of its 9,973 exclusions and exclude **none** of the
  19,392 genomes it keeps. Two counts match the notebook exactly — 1,896 with
  no year, 203 with no country. The 6,954 remaining are its NG-MAST criterion,
  and the published collection kept no NG-MAST column, so that one cannot be
  checked against the curated data.

`st-unresolved` deliberately does not apply to S. aureus or S. pneumoniae,
which keep a digest as a genotype of one — 3.7% of S. aureus. That is a
separate curation decision.

## Curator invitations

Curators are invited by a one-time link rather than a handed-out password, so
no password AMRnet chose is ever written in an email. SES is called with
`--cli-input-json` from a 0600 file, because argv is visible to `ps`.

**One bug worth naming:** the invitation link was minted without the `#`. The
client mounts a `HashRouter`, so the browser asked the server for
`/admin/set-password`, the server answered with the SPA's `index.html`, and the
router — finding no hash — rendered `/`. All five curators landed on the AMRnet
home page holding a valid token, with nothing to distinguish it from an expired
link. The rule now lives in a tested helper.

## Loading and caching

- `scripts/load-dev.js` stages and swaps, so live data stays intact and no
  release is recorded.
- `client/src/idb.ts` `DB_VERSION` is at 45. It is the only thing that
  invalidates the browser cache, which stores whole genome records and never
  compares them against `amrnetdb_version` — so a reload is invisible until
  this moves.

## Tests

372 pass, 0 fail, 0 skipped, with a local mongod on 27018. Mongo tests connect
at module scope: `node:test` evaluates a `skip` option when `it()` is
registered, before `before()` has run, so connecting in `before()` silently
skips them.

## Not included

Nothing here touches `main`. Note that #467 is open for `development` → `main`,
so merging this loads that release.
