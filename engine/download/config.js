/**
 * Upstream endpoints and credentials for the download stage.
 *
 * Credentials come from the environment with no defaults, and a missing one is
 * an error at the point of use rather than a silent fall-through to an
 * unauthenticated request. This matches AMRNET_JWT_SECRET and
 * AMRNET_ADMIN_KEY: the application fails closed.
 *
 * This module is deliberately free of network code so it can be imported by
 * tests and by scripts that only want to know what is configured.
 */

/**
 * Pathogenwatch API root.
 *
 * next.pathogen.watch answers every request with a 307 to pathogen.watch. A
 * download of a hundred thousand genomes makes two requests each, so going to
 * the host that serves them saves a quarter of a million redirects and the
 * risk that one of them drops a header on the way.
 */
export const PATHOGENWATCH_URL = 'https://pathogen.watch';

/**
 * Enterobase API root, version included.
 *
 * Enterobase retired v2.0 without a deprecation period: on 14 December 2026
 * every ``/api/v2.0/...`` route answered 404, and ``/api/v2_0`` and
 * ``/api/v3.0`` do too — only the underscored ``v3_0`` resolves. The v3_0
 * spec at ``/api/v3_0/swagger`` keeps the three routes this stage uses
 * (``straindata``, ``AMRdata``, ``{scheme}/sts``), the ``assembly_status``
 * filter and Basic authentication, so the version string is the whole of the
 * change. Rebuilding the root on a version bump is the only thing to do here:
 * the clients compose their paths from it.
 */
export const ENTEROBASE_URL = 'https://enterobase.warwick.ac.uk/api/v3_0';

/**
 * Pathogenwatch's numeric organism ids, by AMRnet collection key.
 *
 * Taken from `ORGANISMS` in pf-webspyder's config.py, which is what the
 * existing manual downloads use.
 */
export const PATHOGENWATCH_ORGANISM_IDS = {
  styphi: '90370',
  kpneumo: '573',
  ngono: '485',
  saureus: '1280',
  strepneumo: '1313',
};

/**
 * The Pathogenwatch projects an organism's published genomes come from.
 *
 * Pathogenwatch calls these projects, not folders, and the search response
 * carries `project` and `projectId` on every genome. Comparing every search
 * row against the live collections on 8 December 2026:
 *
 * ============  ======  ========  ==========  ================  ==============
 * organism      live    Archive   Always-on   new in Always-on  expected, QC'd
 * ============  ======  ========  ==========  ================  ==============
 * kpneumo       48,158    48,159     100,061            52,342          95,595
 * saureus       40,122    40,122     102,031            68,957          98,988
 * strepneumo    35,603    35,603      83,436            69,591          81,196
 * ============  ======  ========  ==========  ================  ==============
 *
 * Always-on is what AMRnet publishes, and the last column is the figure each
 * collection should reach once failed-QC genomes are dropped — confirmed by
 * the curators, and consistent with the QC pass rate in the downloaded data.
 *
 * The live collections match Archive, not Always-on: exactly for saureus and
 * strepneumo, and to within one genome for kpneumo. Archive is the snapshot
 * they were last built from and it has gained nothing since, which is why a
 * release roughly triples all three.
 *
 * .. note::
 *
 *    The search API ignores a project filter in the request body: `folders:
 *    [2]`, `projectId: 2` and `project: "Archive"` all come back with the same
 *    148,535 rows for organism 573. The filter is applied to the rows instead,
 *    which works because the project travels with each one.
 */
export const PATHOGENWATCH_PROJECTS = {
  kpneumo: [{ id: 1, name: 'Always-on' }],
  saureus: [{ id: 1, name: 'Always-on' }],
  strepneumo: [{ id: 1, name: 'Always-on' }],
};

/**
 * What each collection should hold once the download has been filtered.
 *
 * Given by the curators. A published figure that misses one of these is a
 * reason to stop and find out why, not to publish and hope.
 */
export const EXPECTED_PUBLISHED = {
  kpneumo: 95_595,
  saureus: 98_988,
  strepneumo: 81_196,
};

/**
 * The project ids an organism is restricted to, and a label for reports.
 *
 * @param {string} organism AMRnet collection key.
 * @returns {{ids: number[], label: string}|null} The filter, or null when the
 *   organism publishes every project.
 */
export function projectFilter(organism) {
  const projects = PATHOGENWATCH_PROJECTS[organism];
  if (!projects?.length) return null;
  return {
    ids: projects.map(project => project.id),
    label: `project: ${projects.map(project => project.name).join(', ')}`,
  };
}

/**
 * Whether an organism's download drops genomes that failed upstream QC.
 *
 * All three Pathogenwatch organisms do. This is the half of the agreed filter
 * that pf-webspyder never implemented: process_alwayson.py selects
 * `folderId == 1` and stops there, so failed-QC genomes reach the published
 * data today. The curators' expected totals in EXPECTED_PUBLISHED are figures
 * after QC, and they are two to five per cent below the Always-on counts,
 * which is the size of what this drops.
 */
export const DROPS_FAILED_QC = {
  kpneumo: true,
  saureus: true,
  strepneumo: true,
};

/**
 * Enterobase's per-database settings.
 *
 * Each database has its own API token: Enterobase issues them per database,
 * not per account, so one token does not open the other.
 */
export const ENTEROBASE_DATABASE_CONFIG = {
  senterica: { tokenEnv: 'ENTEROBASE_API_TOKEN', assemblyStatus: 'Assembled' },
  ecoli: { tokenEnv: 'ENTEROBASE_ECOLI_API_TOKEN', assemblyStatus: 'Assembled' },
};

/**
 * Pathogenwatch's bulk CSV downloads, by organism.
 *
 * The genome details endpoint returns typing summaries only — mlst, cgmlstSt,
 * kleborateK, a QC flag — and none of the columns the dashboard actually
 * shows: no YbST, no Bla_ESBL_acquired, no resistance_score, no K_locus, no
 * lincode. Those come from these CSVs, one file per analysis, each keyed by
 * `Genome ID`, which is the genome's uuid. Merging them on that key is the
 * step pf-webspyder does with a four-way join.
 *
 * The call is::
 *
 *     POST https://pathogen.watch/api/downloads/<type>?job=<job>
 *     X-API-Key: <key>
 *     Content-Type: application/x-www-form-urlencoded
 *
 *     ids=<comma-separated genome uuids>
 *
 * .. important::
 *
 *    Every job id in pf-webspyder's config is stale — kaptive-3390273-2,
 *    lincodes-3390273-1, mlst-1280-1 and mlst-1313-1 are all rejected now.
 *    The ids below were read from the live API on 8 December 2026. When one
 *    expires, send a deliberately wrong job: the 400 lists every valid id.
 *
 * .. warning::
 *
 *    How to ask for a whole organism at once is not settled. `ids=573`
 *    redirects to a pre-signed S3 object that comes back as an empty gzip,
 *    and a list of genome uuids answered 500 on the one job tried. There are
 *    complete exports on disk under pf-webspyder/downloads, so the call does
 *    work in some form; until it is pinned down this config records what to
 *    ask for rather than a working request. Do not treat a published
 *    collection as complete on the strength of the details endpoint alone.
 */
export const PATHOGENWATCH_BULK_JOBS = {
  kpneumo: {
    // Klebsiella's analyses are keyed on the genus-level 3390273, not 573.
    kleborate: 'kleborate-3390273-3',
    kaptive: 'kaptive-3390273-3',
    lincodes: 'lincodes-3390273-3',
    mlst: 'mlst-3390273-3',
    cgmlst: 'cgmlst-573-2',
    core: 'core-573-1',
    amrfinder: 'amrfinder-573-2',
  },
  saureus: {
    mlst: 'mlst-1280-4',
    cgmlst: 'cgmlst-1280-2',
    core: 'core-1280-1',
    paarsnp: 'paarsnp-1280-1',
    amrfinder: 'amrfinder-1280-4',
  },
  strepneumo: {
    mlst: 'mlst-1313-3',
    cgmlst: 'cgmlst-1313-1',
    paarsnp: 'paarsnp-1313-2',
    poppunk: 'poppunk-1313-3',
    serotype: 'serotype-seroba-2',
    'spn-pbp-amr': 'spn-pbp-amr-2',
    amrfinder: 'amrfinder-1313-2',
  },
};

/** Downloads every organism has, where no job id is organism-specific. */
export const PATHOGENWATCH_COMMON_JOBS = {
  metadata: null,
  metrics: 'metrics-2',
  speciator: 'speciator-2',
};

/** Page size for Pathogenwatch genome id searches. */
export const PATHOGENWATCH_PAGE_SIZE = 100;

/** Page size for Enterobase straindata. */
export const ENTEROBASE_PAGE_SIZE = 5000;

/**
 * Read a required environment variable.
 *
 * @param {string} name Variable name.
 * @param {object} [env] Environment to read, for tests.
 * @returns {string} The value.
 * @throws {Error} When unset or blank, naming the variable.
 */
export function required(name, env = process.env) {
  const value = env[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${name} is not set. The download stage cannot run without it.`);
  }
  return value.trim();
}

/**
 * The Pathogenwatch API key.
 *
 * .. warning::
 *
 *    pf-webspyder's config.py carries this key in plaintext on line 9. That
 *    key is compromised by having been written down and must be rotated; the
 *    rotated one belongs here, in the environment, and nowhere in a file.
 *
 * @param {object} [env] Environment to read, for tests.
 * @returns {string} The key.
 */
export function pathogenwatchKey(env = process.env) {
  return required('PATHOGENWATCH_API_KEY', env);
}

/**
 * The Enterobase API token for a database.
 *
 * @param {string} database Enterobase database name.
 * @param {object} [env] Environment to read, for tests.
 * @returns {string} The token.
 */
export function enterobaseToken(database, env = process.env) {
  const config = ENTEROBASE_DATABASE_CONFIG[database];
  if (!config) {
    throw new Error(`enterobaseToken: unknown database '${database}'`);
  }
  return required(config.tokenEnv, env);
}
