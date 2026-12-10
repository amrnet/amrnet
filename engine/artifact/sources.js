/**
 * What one ETL run handles.
 *
 * The unit of work is not an organism, it is an upstream source. A
 * Pathogenwatch download is already one collection, so source and collection
 * share a name. An Enterobase download is a whole database that the catalogue
 * stage splits, so running it per collection would fetch the same rows two or
 * three times over and give the three results no guarantee of agreeing with
 * each other.
 *
 * Seven sources cover all ten AMRnet collections, and that list is what the
 * scheduled pipeline fans out over.
 */

import { ENTEROBASE_DATABASES, ORGANISM_SOURCE } from '../harmonise/columns.js';

/** Pathogenwatch collections, one download each. */
export const PATHOGENWATCH_SOURCES = Object.keys(ORGANISM_SOURCE)
  .filter(organism => ORGANISM_SOURCE[organism] === 'pathogenwatch')
  .sort();

/** Enterobase databases, one download feeding several collections. */
export const ENTEROBASE_SOURCES = Object.keys(ENTEROBASE_DATABASES).sort();

/** Every source the pipeline runs, in a stable order. */
export const SOURCES = [...PATHOGENWATCH_SOURCES, ...ENTEROBASE_SOURCES].sort();

/**
 * The source an AMRnet collection arrives in.
 *
 * The reverse of `resolveSource`, and the lookup the publish side needs: a
 * curator works on `shige`, but the artifact that holds it is filed under the
 * `ecoli` download it was split out of.
 *
 * @param {string} collection AMRnet collection key.
 * @returns {string} Source key.
 */
export function sourceOf(collection) {
  if (PATHOGENWATCH_SOURCES.includes(collection)) return collection;

  const owner = ENTEROBASE_SOURCES.find(database => ENTEROBASE_DATABASES[database].includes(collection));
  if (owner) return owner;

  throw new Error(`sourceOf: '${collection}' is not an AMRnet collection`);
}

/**
 * What a source means to the download, harmonise and catalogue stages.
 *
 * The `organism` returned is what stages 1 and 3 are called with. For
 * Enterobase that is the database key, which is also the name of its first
 * collection — the convention the catalogue stage already relies on, since one
 * column map covers every collection from the same database.
 *
 * @param {string} source Source key, from SOURCES.
 * @returns {{source: string, kind: string, organism: string, collections: string[]}} Resolved source.
 */
export function resolveSource(source) {
  if (ENTEROBASE_DATABASES[source]) {
    return {
      source,
      kind: 'enterobase',
      organism: source,
      collections: [...ENTEROBASE_DATABASES[source]],
    };
  }

  if (ORGANISM_SOURCE[source] === 'pathogenwatch') {
    return { source, kind: 'pathogenwatch', organism: source, collections: [source] };
  }

  // A collection that is not a source of its own is the most likely mistake
  // here, so name the source it belongs to rather than just refusing.
  const owner = Object.keys(ENTEROBASE_DATABASES).find(database => ENTEROBASE_DATABASES[database].includes(source));
  if (owner) {
    throw new Error(`resolveSource: '${source}' is downloaded as part of '${owner}', not on its own`);
  }

  throw new Error(`resolveSource: unknown source '${source}'. Known sources: ${SOURCES.join(', ')}`);
}
