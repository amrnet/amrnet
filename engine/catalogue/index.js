/**
 * Stage 4 of the ingestion engine: cataloguing.
 *
 * Harmonised rows in, AMRnet's published collections out. An Enterobase
 * download is one database holding several collections' worth of genomes —
 * the Salmonella database yields both `senterica` and `sentericaints`, the
 * E. coli database yields `ecoli`, `decoli` and `shige` — so this stage
 * decides which collections each genome belongs to and names its lineage.
 *
 * A Pathogenwatch download is already a single collection and passes straight
 * through.
 *
 * Like stage 3 this is pure, so a curator can be shown what an update would
 * add to each collection before anything is published.
 *
 * Two things worth knowing, both covered in collections.js:
 *
 *   * The collections are not a partition. An EIEC genome belongs to both
 *     `decoli` and `shige`, by design, so the collection counts sum to more
 *     than the number of input rows.
 *   * A genome can belong to a collection without having a lineage. HC150 and
 *     HC400 name lineages; they do not decide membership.
 *
 * See docs/ingestion-engine.rst.
 *
 * @example
 * const { rows } = harmonise(salmonellaDownload, { organism: 'senterica' });
 * const { collections } = catalogue(rows, { database: 'senterica' });
 * collections.sentericaints.rows.length;
 */

import { ENTEROBASE_DATABASES, columnsFor } from '../harmonise/columns.js';
import { ENTEROBASE_COLLECTIONS, PATHOGENWATCH_COLLECTIONS, canonicalPathovar } from './collections.js';
import { CANONICAL, DASHBOARD_VIEW } from '../../shared/fieldNames.js';

/** The field the dashboard reads a genome's lineage from. */
export const LINEAGE_FIELD = 'LINEAGE';

/**
 * Split harmonised rows into AMRnet collections.
 *
 * Rows are not copied: a row that belongs to two collections is the same
 * object in both, and it carries the lineage of whichever collection labelled
 * it last. Call `catalogue` once per collection if you need to keep two
 * different lineages for the same genome.
 *
 * Excluded rows (``'dashboard view': 'exclude'``) are catalogued too, so
 * a curator can see which collection an excluded genome would have joined.
 * They are counted separately in the report.
 *
 * @param {object[]} rows Harmonised rows, from stage 3.
 * @param {object} options Options.
 * @param {string} options.database Enterobase database key ('senterica',
 *   'ecoli') or a Pathogenwatch collection key ('kpneumo', ...).
 * @param {object} [options.columns] Column overrides, see columns.js.
 * @returns {{collections: object, report: object}} Per-collection rows and counts.
 */
export function catalogue(rows, { database, columns: overrides } = {}) {
  if (!database) {
    throw new Error('catalogue: a database is required');
  }

  if (PATHOGENWATCH_COLLECTIONS.includes(database)) {
    return passThrough(rows, database);
  }

  const members = ENTEROBASE_DATABASES[database];
  if (!members) {
    throw new Error(`catalogue: unknown database '${database}'`);
  }

  // Every collection from one database shares the database's column map.
  const columns = columnsFor(members[0], overrides);

  const collections = Object.fromEntries(members.map(name => [name, { rows: [], included: 0, excluded: 0 }]));

  for (const row of rows) {
    // One label for EIEC however it was identified. The row object is shared
    // between collections, so this is written once, here, rather than per
    // collection — see the note above about rows not being copied.
    if (columns.pathovar) {
      const canonical = canonicalPathovar(row, columns);
      if (canonical !== null) row[columns.pathovar] = canonical;
    }

    for (const name of members) {
      const definition = ENTEROBASE_COLLECTIONS[name];
      if (!definition.belongs(row, columns)) continue;

      // A collection that rewrites any published column gets its own copy:
      // the row object is shared between collections, and sentericaints
      // wants the lineage in GENOTYPE and a serovar read off that lineage
      // where senterica wants the ST and SISTR's own call.
      const member = definition.overrides ? { ...row } : row;
      member[LINEAGE_FIELD] = definition.lineage(row, columns);
      if (definition.overrides) {
        for (const [column, value] of Object.entries(definition.overrides(row, columns))) {
          if (column && value !== null) member[column] = value;
        }
      }

      const bucket = collections[name];
      bucket.rows.push(member);
      if (member[CANONICAL.dashboardView] === DASHBOARD_VIEW.exclude) {
        bucket.excluded += 1;
      } else {
        bucket.included += 1;
      }
    }
  }

  return { collections, report: reportFor(database, collections) };
}

/**
 * A Pathogenwatch download is already one collection.
 *
 * @param {object[]} rows Harmonised rows.
 * @param {string} name Collection key.
 * @returns {{collections: object, report: object}} One collection.
 */
function passThrough(rows, name) {
  const collections = {
    [name]: {
      rows,
      included: rows.filter(row => row[CANONICAL.dashboardView] !== DASHBOARD_VIEW.exclude).length,
      excluded: rows.filter(row => row[CANONICAL.dashboardView] === DASHBOARD_VIEW.exclude).length,
    },
  };
  return { collections, report: reportFor(name, collections) };
}

/**
 * Summarise a catalogue run for the review screen.
 *
 * @param {string} database Database or collection key.
 * @param {object} collections The catalogued collections.
 * @returns {object} Counts per collection, plus lineage coverage.
 */
function reportFor(database, collections) {
  return {
    database,
    collections: Object.entries(collections).map(([name, bucket]) => {
      const withLineage = bucket.rows.filter(row => row[LINEAGE_FIELD]).length;
      return {
        collection: name,
        total: bucket.rows.length,
        included: bucket.included,
        excluded: bucket.excluded,
        // A genome with no lineage is still published; a sharp drop here
        // usually means a clustering column did not arrive in the download.
        withLineage,
        withoutLineage: bucket.rows.length - withLineage,
      };
    }),
  };
}

export {
  DECOLI_PATHOTYPES,
  ENTEROBASE_COLLECTIONS,
  INTS_SEROVARS,
  PATHOGENWATCH_COLLECTIONS,
  TYPHOIDAL_SEROVARS,
} from './collections.js';
