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

/** Enterobase API root, version included. */
export const ENTEROBASE_URL = 'https://enterobase.warwick.ac.uk/api/v2.0';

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
 * Pathogenwatch folder ids, for the organisms where AMRnet downloads a subset.
 *
 * K. pneumoniae is curated into folders upstream: 1 is "Always-on", 2 is
 * "Archive". AMRnet publishes Always-on only. The other organisms have no
 * folder split, and downloading every genome is correct for them.
 *
 * .. danger::
 *
 *    The search API ignores this. Measured on 8 December 2026: organism 573
 *    answers 148,535 genomes with no filter, with ``folders: [1]``, with
 *    ``folderId: 1`` and with ``folder: [1]`` alike, while the live kpneumo
 *    collection holds 41,926. The genome documents carry no folder field
 *    either, so nothing downloaded can be filtered by folder afterwards, and
 *    no folders endpoint was found by probing.
 *
 *    The filter is still sent, in case the API grows support for it, but it
 *    selects nothing today. Until the Always-on membership can be read from
 *    somewhere, a kpneumo publish would put three and a half times the
 *    intended genomes on the dashboard. This has to be settled with the
 *    Pathogenwatch team before kpneumo is published.
 */
export const PATHOGENWATCH_FOLDERS = {
  kpneumo: [1],
};

/**
 * Whether an organism's download drops genomes that failed upstream QC.
 *
 * Only K. pneumoniae has this rule, and it is the half of the agreed filter
 * that pf-webspyder never implemented: process_alwayson.py selects
 * `folderId == 1` and stops there, so failed-QC genomes reach the published
 * data today.
 */
export const DROPS_FAILED_QC = {
  kpneumo: true,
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
