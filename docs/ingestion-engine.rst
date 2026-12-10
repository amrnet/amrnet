Ingestion engine (design)
=========================

.. note::

   This is a design, and it is partly built. Stages 1 and 3 to 5 — download,
   harmonise, catalogue, publish and rollback — exist under ``engine/`` with
   tests. Stage 2, the raw artifact in object storage, does not.

   The curation page at ``#/admin`` is wired to what exists: live genome
   counts, upstream counts, the version history and Restore are real. The
   parts that need the harmonisation dry run say so on the card rather than
   showing a figure. The record editor it replaced moved to
   ``#/admin/records``.

Why
---

AMRnet's databases are refreshed by hand. A curator downloads from
Pathogenwatch or Enterobase with local scripts, cleans the metadata, and
uploads a CSV through the admin page. The scripts live outside the repository,
the cleaning rules live in a curator's head and on a Miro board, and the admin
page is a diff editor that cannot say what an upload will change.

The engine automates the download and the cleaning, and gives the curator a
page that answers three questions before they commit to anything:

* Is there new data for my organism?
* How much of it survives cleaning?
* If I publish it and it is wrong, how do I get back?

The curator's loop
------------------

#. A scheduled job counts what is available upstream for each organism, and
   stores the count. Monthly, by default.
#. The curator opens the curation page and sees, per organism in their remit:
   what is live, what is upstream, and the difference, split into rows that
   pass harmonisation and rows that do not.
#. The curator reviews the update: where the new genomes come from, the
   exclusions grouped by rule, and what moves in the published figures.
#. The curator publishes. The new data becomes the live version; the previous
   version stays restorable.

Nothing in this loop requires the curator to wait for a download. The counting
step is cheap and already done by the time they arrive. The expensive work
happens between review and publish.

Stages
------

These are the stages from the ``Data lake new macro version`` frame of the
Data_flow_AMRnet Miro board, which this design follows.

**1. Ingest.** Pull from the upstream API into an unmodified artifact.
Pathogenwatch for *S*. Typhi, K. pneumoniae and N. gonorrhoeae; Enterobase for
the Salmonella and E. coli / Shigella databases. Nothing is interpreted at this
stage, so that a cleaning bug never requires re-downloading.

**2. Store raw.** The artifact goes to object storage, keyed by organism and
run timestamp. This is the audit trail: any published version can be traced to
the bytes it came from.

**3. Transform.** Organism-specific harmonisation — see `Harmonisation rules`_.
This stage is pure: raw artifact in, cleaned table plus an exclusion report
out. Because it is pure it can be run as a **dry run**, which is what produces
the "604 ready, 55 excluded" split on the curation page.

**4. Catalogue.** The cleaned table is split into AMRnet's published
collections. The split is not one-to-one with the upstream databases:

.. list-table::
   :header-rows: 1

   * - Upstream
     - Filter
     - AMRnet collection
   * - Enterobase E. coli / Shigella
     - not classified Shigella
     - ``ecoli``
   * - Enterobase E. coli / Shigella
     - pathotype STEC, EHEC, ETEC, EPEC or EIEC
     - ``decoli``
   * - Enterobase E. coli / Shigella
     - any Shigella species, or EIEC
     - ``shige``
   * - Enterobase Salmonella
     - HC2850=2, minus serotype Typhi and Paratyphi A/B/C
     - ``senterica``
   * - Enterobase Salmonella
     - serotype Typhimurium or Enteritidis
     - ``sentericaints``
   * - Pathogenwatch
     - per organism
     - ``styphi``, ``kpneumo``, ``ngono``

.. important::

   The membership rules above come from the published organism pages
   (``docs/ecoli.rst`` and its siblings), not from the Miro board, and they
   differ from it in two ways that matter.

   The board puts "filter by HC400" before ``shige`` and "filter by HC150"
   before ``sentericaints``. On the organism pages both clusterings are how a
   **lineage is named**, not how membership is decided: a Typhimurium genome
   belonging to no known HC150 cluster is still in the invasive collection,
   it simply has no lineage label. Treating them as filters would silently
   drop genomes AMRnet publishes today.

   The board also reads as a series of filters, which looks like a partition.
   It is not one. EIEC genomes belong to both ``decoli``, which lists EIEC
   among its pathotypes, and ``shige``, which is "Shigella + EIEC", so the
   collection counts sum to more than the number of genomes downloaded.

**5. Publish.** The catalogued collections replace the live ones, as a new
version. See `Publishing and rollback`_.

Harmonisation rules
-------------------

The rules are recorded on the ``Data ingestion - Enterobase`` Miro board and
repeated for Pathogenwatch on ``Data_flow_AMRnet``. They are summarised here;
the board remains the source of truth until they are implemented in code, at
which point the code becomes the source of truth and this section should point
at it.

Applied to every organism:

* **Duplicates.** Sample accessions collide. Flag duplicates in a new field;
  flagged rows are excluded from the dashboard view rather than deleted.
* **Country.** Harmonise names. Reject blanks and non-countries:
  ``Unknow``, ``unresolved``, ``South america``, ``Antiles``,
  ``South-east Asia``, ``Western Asia``, ``North Africa``, ``West Africa``,
  ``Yugoslavia``, ``Jugoslavia``, ``Poland/Hungary``, ``India/Nepal``,
  ``India/Burma``, ``Korea``, ``Middle East``. France means Metropolitan
  France. Guadeloupe, Réunion, Martinique and Mayotte have no geometry in the
  World Atlas TopoJSON and cannot be drawn on the map.
* **Dates.** Reject invalid values (``-2205``, ``0``, ``1``, ``235``, ``1200``,
  ``1545``, ``201906``). Split into year, month and day.
* **MLST.** Reject blank or ``-ve`` ``MLST_Achtman``.
* **Source.** Source values are mixed into the accession column and must be
  separated out.
* **HC columns.** The ``d`` prefix becomes ``HC``: ``d0``…``d2850`` →
  ``HC0``…``HC2850``.

Salmonella additionally rejects invalid ``SISTR1 Serovar`` values (``-ve``,
``NA``, ``ND``, ``-:-:-``, and the ``IIIb <n>:r:z`` patterns).

.. note::

   Country names are mapped by ``shared/countryNames.js`` and validated
   against ``shared/countries.js``, the same two modules the dashboard uses.
   This is deliberate: those names are the keys of the World Atlas TopoJSON
   the map draws from, so an engine with its own copy would eventually emit a
   name the map cannot match, and those genomes would disappear from the map
   with nothing logged. Do not fork them.

Columns the engine adds: ``amrnet_id``, ``year``, ``month``, ``day``,
``collection`` (lab contact + year), ``unique_sample``, and
``amrnet_dashboard_view`` — ``Exclude`` when a required field (country, year,
MLST/genotype, serotype) is blank or invalid, ``Include`` otherwise.

For ``sentericaints``, HC150 maps to lineage:

.. list-table::
   :header-rows: 1

   * - HC150
     - Lineage
   * - 305
     - iTYM ST19-L1
   * - 1547
     - iTYM ST19-L3
   * - 48
     - iTYM ST19-L4
   * - 9882
     - iTYM ST313-L1
   * - 728 (and HC50=728)
     - iTYM ST313-L2
   * - 12675
     - iENT CEAC
   * - 2452
     - iENT WAC

Sources: Feasey 2016 (Enteritidis), van Puyvelde 2023 (Typhimurium), as
listed on ``docs/sentericaints.rst``. Note that iTYM ST313-L2 is the one
lineage needing two clustering levels, so this cannot be a plain HC150 lookup.

Download filters
----------------

K. pneumoniae from Pathogenwatch: projects **Always-on** *and* QC **Passed**.
Failed QC is excluded.

.. warning::

   ``process_alwayson.py`` in ``pf-webspyder`` filters on ``folderId == 1``
   (Always-on) but applies no QC filter, so it currently includes genomes that
   failed QC. ``report_parser.py`` does record a ``QC`` column, so the
   information is available; the filter is simply missing.

   ``engine/download/`` applies both halves. It filters on the downloaded
   record rather than in the search, so the raw artifact still holds every
   genome and the exclusion is a decision the stage records — its report
   carries a ``failedQc`` count — rather than data dropped before anyone can
   audit it. A genome whose QC state cannot be read is treated as not passing,
   so a shape change upstream shows up as genomes going missing rather than as
   failed-QC genomes reaching the dashboard.

Counting what is upstream
-------------------------

``scripts/check-upstream.js`` is the scheduled half of the curator's loop. It
writes one ``upstream_checks`` document per organism and touches no genome
data: for Pathogenwatch it reads ``meta.count`` off a one-record search, and
for Enterobase it asks for one record and reports whatever total the response
carries.

Each check records how far it can be trusted, because the two sources differ
in a way that matters:

``scope: 'collection'``
    Pathogenwatch. The count is this organism's alone, so the page shows the
    difference against what is live.

``scope: 'database'``
    Enterobase. The count covers the whole database, which stage 4 later
    splits into several AMRnet collections, so subtracting one collection's
    live total from it would be meaningless. The page shows the figure and
    draws no difference from it.

``approximate: true``
    The figure is an upper bound. K. pneumoniae is counted before the
    failed-QC filter, which has no verified expression in the search API, so
    the publishable total is lower. The page renders this as ``≈ + N``.

A count Enterobase will not supply is recorded as ``null`` with the reason,
not as zero. The page then says "no count available" rather than implying the
database is empty.

An organism whose upstream credential is unset is skipped and reported. A run
that could check nothing exits non-zero, so a scheduler notices.

Credentials are ``PATHOGENWATCH_API_KEY``, ``ENTEROBASE_API_TOKEN`` and
``ENTEROBASE_ECOLI_API_TOKEN``, read from the environment with no defaults —
see ``.env.example``.

Publishing and rollback
-----------------------

Each organism has its own database, and the API reads its genomes from a
collection with a fixed name — ``amrnetdb_styphi``, ``amrnetdb_ints`` and so
on, listed in ``shared/organismCollections.js``. That name does not change
when a new version is published, so neither the API nor the dashboard needs to
know versions exist.

Beside the live collection sit archived copies named ``<collection>_v<n>``.
The live collection *is* the current version; the archives are the versions
before it. Publishing means: archive what is live, stage the new rows beside
it, then replace it. Rolling back is the same move in reverse, and it archives
the version it replaces, so a rollback can itself be undone.

Both replacements use MongoDB's ``$out``, which writes a temporary collection
and renames it over the target. That matters twice over: a reader sees either
the old collection or the new one and never an empty one, and the target's
indexes survive the swap. A two-step rename would leave a window in which the
dashboard reports zero genomes — worse than an error, because it looks like
real data.

The publish as a whole is not atomic. If the process dies between archiving
and replacing, the live collection still holds the old version and no release
is recorded, which is exactly the state a retry starts from. The failure mode
is a wasted archive, not a half-published database.

Publishing zero genomes is refused rather than performed. ``$out`` from an
empty collection is a no-op, so it would silently leave the old data live
while reporting success; an empty result is almost always an upstream problem.

Two superseded versions are kept, as agreed. A pruned release stays in the
history, marked as no longer restorable, so the curation page can show that
v14 existed without offering a Restore button for it. Older raw artifacts stay
in object storage, so a version beyond the retained two can be rebuilt by
re-running the transform rather than re-downloading.

The curation page shows the retained versions with their genome counts and a
Restore button, so that publishing reads as a reversible act.

State the engine must keep
--------------------------

``routes/api/curation.js`` serves the page from three collections in
``amrnet_admin``. Only ``releases`` has a writer so far:

``upstream_checks``
    One document per organism per check: ``organism``, ``checkedAt``,
    ``upstreamCount``, ``liveCount``, and the source checked. Written by the
    scheduled job; read by the card's "Upstream" figure.

``dry_runs``
    The result of a transform dry run: counts of rows ready and excluded,
    exclusions grouped by rule, country and year breakdowns, and the projected
    change to published figures. Read by the review screen.

``releases``
    One document per published version: ``organism``, ``version``,
    ``publishedAt``, ``publishedBy``, ``genomes``, ``included``, ``excluded``,
    the raw artifact key, whether it is ``live``, and whether its data is still
    ``archived``. Read by the version strip; written by publish and rollback.
    Implemented in ``engine/publish/releases.js``.

What already exists
-------------------

``pf-webspyder`` (not in this repository) has most of stage 1 working:

* ``orchestrator.py`` runs six steps and is scheduled on EventBridge every 15
  days, stopping its own EC2 instance afterwards.
* Steps 1–3 download from Pathogenwatch and Enterobase in parallel and do a
  simple merge.
* ``enterobase/`` has working Pathovar, Enterobase, SISTR1/SeqSero2 and AMR
  modules.

What is missing:

* **Step 4** is a stub: ``# TODO: add load_mongodb equivalent for PW data once
  schema is finalised``. What exists, ``enterobase/load_mongodb.py``, writes to
  ``enterobase.senterica``, not to an ``amrnetdb_*`` collection.
* **Step 5** is a stub: ``# TODO: implement API push once endpoint + auth
  confirmed``.
* **Harmonisation.** The ``Harmonize/`` directory is empty. Every rule in
  `Harmonisation rules`_ is unimplemented.
* **Stage 2 entirely.** Nothing is written to object storage, so a published
  version cannot yet be traced back to the bytes it came from.
* **A live API run.** ``engine/download/`` is written against the request and
  response shapes ``pf-webspyder`` relies on, and tested against those shapes
  with an injected fetch. It has never been run against either service: the
  Pathogenwatch key is awaiting rotation and no Enterobase token was
  available. Confirm a real response before trusting a published figure.

Before reusing this code
------------------------

.. warning::

   ``config.py`` line 9 hardcodes a Pathogenwatch API key in plaintext. It must
   be moved to an environment variable and the key rotated before any of
   ``pf-webspyder`` is committed anywhere, and certainly before it is made
   public. ``enterobase/enterobase_config.py`` already does this correctly
   (``ENTEROBASE_API_TOKEN`` from the environment or a ``.env``) and is the
   pattern to follow.

   This repository's own convention is the same: ``AMRNET_JWT_SECRET`` and
   ``AMRNET_ADMIN_KEY`` are read from the environment with no default, and the
   application fails closed when they are unset.

Output field names
------------------

.. danger::

   The names the engine writes are **not** the names the published collections
   use, and publishing before this is reconciled would hide every genome it
   wrote. Checked against the live collections on 2026-12-08:

   .. list-table::
      :header-rows: 1

      * - Engine writes
        - Published collections hold
      * - ``amrnet_dashboard_view: 'Include' | 'Exclude'``
        - ``dashboard view: 'include' | 'exclude'`` — a space, and lower case
      * - ``amrnet_id`` everywhere
        - ``amrnet_id`` in the five Enterobase collections, ``Amrnet_id`` in
          styphi, kpneumo, ngono and strepneumo, and **no id at all** in
          saureus
      * - ``NAME`` everywhere
        - ``NAME`` in the Pathogenwatch collections, ``Name`` in the
          Enterobase ones
      * - ``LINEAGE``
        - no such field; the lineage label lives in ``GENOTYPE``, and the
          clustering columns are ``LINcode`` (E. coli, Shigella) or
          ``lincode`` (kpneumo)
      * - ``HC150``, ``HC2850`` (the ``d`` prefix rewritten)
        - ``HC_d150``, ``HC_d200``, ``HC_d2850``, ``HC_d400`` — the ``d`` kept
      * - ``year``, ``month``, ``day``, ``collection``, ``unique_sample``,
          ``amrnet_exclusions``
        - absent from every published collection

   Every API query filters on ``{'dashboard view': 'include'}``
   (``routes/api/optimized.js``, ``aggregations.js``, ``publicApi.js``), so a
   published document without that exact field and value is invisible to the
   dashboard.

   ``COUNTRY_ONLY``, ``DATE`` and ``GENOTYPE`` do match, which is why those
   three renames are the ones already documented.

   The live data also carries its own versioning — ``amrnet_version``,
   ``amrnetdb_version``, ``amrnetdb_date`` — which the ``releases`` collection
   duplicates in a different place rather than reading.

.. note::

   ``sentericaints`` is where this was easiest to confirm. Its ``GENOTYPE``
   holds exactly the seven published lineage names and nothing else, and
   ``HC_d150`` maps to them one-to-one: 48 → iTYM ST19-L4 (28,976 genomes),
   305 → ST19-L1 (12,022), 728 → ST313-L2 (3,535), 1547 → ST19-L3 (1,568),
   2452 → iENT WAC (588), 12675 → iENT CEAC (530). There is no ``HC50``
   column, so ``intsLineage`` applies the documented HC50 tiebreak only when
   the column is present — see ``engine/harmonise/lineages.js``.

Resistance phenotypes
---------------------

.. container:: justify-text

   Pathogenwatch's PAARSNP analysis reports an inferred phenotype per agent as
   a word. Every published AMRnet collection stores ``1`` and ``0`` instead,
   and the dashboard rules compare against the number, so
   ``engine/download/analyses.js`` maps the word as it reads the report. The
   organisms this applies to are the ones with a PAARSNP library:
   *S.* Typhi, *N. gonorrhoeae*, *S. aureus* and *S. pneumoniae*.

   .. list-table::
      :header-rows: 1

      * - PAARSNP reports
        - AMRnet stores
        - Why
      * - ``Resistant``
        - ``1``
        - A resistance determinant is present.
      * - ``Inducible``
        - ``1``
        - *S. aureus* inducible clindamycin resistance — the *erm*-mediated
          MLSb phenotype a D-test detects. CLSI and IDSA both say to report it
          as clindamycin resistant, because clindamycin therapy selects for
          the constitutive phenotype and treatment fails. See
          :doc:`saureus`.
      * - ``Intermediate``
        - ``0``
        - A curated effect in the Pathogenwatch library, assigned where the
          evidence puts an isolate between susceptible and resistant. Counted
          as not resistant: AMRnet's curators weighed it against ``Inducible``
          in December 2026 and kept it susceptible, which is also what AMRnet
          has always published. See :doc:`strepneumo`.
      * - ``None``
        - ``0``
        - No determinant for that agent.

   The library's own vocabulary is narrower than the report's: ``RESISTANT``,
   ``INTERMEDIATE`` and ``INTERMEDIATE_ADDITIVE`` are the only effects
   `FORMAT.md <https://github.com/pathogenwatch/amr-libraries/blob/main/FORMAT.md>`_
   defines, and ``INTERMEDIATE_ADDITIVE`` means intermediate when one member of
   a mechanism is present and full resistance when all are. The per-organism
   libraries are public — *S. pneumoniae* is
   `1313.toml <https://github.com/pathogenwatch/amr-libraries/blob/main/1313.toml>`_,
   *S. aureus* ``1280.toml`` — and list both the agents each organism is called
   for and the determinant behind every call.

.. warning::

   β-lactam columns for *S. pneumoniae* are **not** phenotype words and are not
   mapped. ``Penicillin``, ``Amoxicillin``, ``Cefotaxime``, ``Ceftriaxone``,
   ``Cefuroxime`` and ``Meropenem`` come from the separate PBP analysis as
   predicted MICs — ``'<= 0.03'``, ``'= 0.25'``, ``'= 2'`` — read by
   ``parseSpnPbpAmr``. Nothing in the dashboard interprets them yet, and the
   published collection does not carry them.

Open decisions
--------------

These need an answer before implementation, and are not assumed here.

**Where the worker runs.** Today ``pf-webspyder`` runs on its own EC2 instance
and stops itself when finished. The alternative is to run it on the AMRnet
host. Its own instance keeps a long download from competing with the dashboard
for memory, which matters for the large Enterobase collections, and it is
already built that way.

**How production gets the data.** Either production re-runs ingestion
independently, or a version approved on dev is promoted to production as an
artifact. Promotion is preferable: it means production publishes exactly the
bytes that were reviewed, and ``deploy/promote-to-production.sh`` already moves
code but no data, so there is a gap to fill rather than a mechanism to replace.

**Whether ``amrnet_admin`` is shared between dev and production.** It currently
lives on whichever mongod the application points at, so dev and production
cannot see each other's curator accounts or approval records, and the two can
drift. If a version is approved on dev and promoted, the approval record has to
be visible to production, which argues for sharing — but that puts a
credential store on a network path it does not have today.
