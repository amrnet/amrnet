import * as compressJson from 'compress-json';
import { IDBPDatabase, openDB } from 'idb';

const DB_NAME = 'amrnetdb';
// Bump version when the schema changes (e.g. new indexes) — and after a data
// reload, because nothing else invalidates this cache. It stores whole
// genome records and never compares them against amrnetdb_version or
// amrnetdb_date, so a browser that has visited before keeps serving the
// previous release's numbers until this number moves. Bumped for the
// December 2026 Enterobase reload, which changed the Pathovar spelling, the
// serotype column and every AMR column, and again for the S. pneumoniae
// reload that turned the PAARSNP phenotype words into the 0/1 flag — a cached
// browser would otherwise still hold 'Resistant' where the rules look for 1,
// and read every drug as 0% and Pansusceptible as 100%. Bumped again for the
// S. aureus and K. pneumoniae reload: S. aureus now counts inducible
// clindamycin resistance as resistant, and K. pneumoniae gained
// num_resistance_classes, which Pansusceptible and the convergence plot read.
// Bumped again because the determinant split was corrected: the acquired
// genes of both organisms had been landing in Variants, so a cached browser
// would still show no kanamycin marker for S. pneumoniae.
// Bumped again for the Salmonella reload that drops Enterobase's
// '(predicted)' marker from the serovar: a cached browser would still
// offer 'Enteritidis' and 'Enteritidis (predicted)' as separate filter
// entries, and Paratyphi A as three.
//
// Bumped again for the reload that follows reading the other spellings of
// collection date and country: K. pneumoniae, S. aureus and S. pneumoniae all
// gained genomes, and S. aureus and K. pneumoniae had already grown from their
// completed downloads. A browser that has visited keeps serving the old counts
// until this number moves, so the growth is invisible without it.
//
// Bumped again for the reload that applies the Always-on project filter and
// the failed-QC drop, which had never run in the publishing pipeline: S. aureus
// goes from 102,326 genomes to 98,944 and S. pneumoniae from 85,069 to 81,197.
// This reload only removes genomes, so a cached browser would keep reporting
// the higher totals and the resistance percentages computed over them, with
// nothing on screen to say the figures are the old ones.
//
// Bumped again because the derived caches never existed. Dashboard.js asks
// IndexedDB for `<organism>_map_v3`, `_map_regions_v3`, `_genotype_v5`,
// `_years_v3`, `_drugs_countries_v5`, `_drugs_regions_v5` and
// `kpneumo_convergence_<variable>`, while the list below held only the
// unversioned names. Every one of those reads threw 'Invalid object store
// name', the error was swallowed by a try/catch, and the data was recomputed
// from scratch on every interaction — which is what made the global filters
// and the reset button slow. The names are now generated from one place, so
// the two cannot drift again.
//
// Bumped again, with the map stores moved to v4, because those objects were
// enormous: K. pneumoniae's two map caches held 326 MB between them, two
// thirds of it drug entries reading `count: 0`. They are no longer written, so
// a v4 object is a fraction of the size — but only for a browser that fetches
// one, hence the bump.
const DB_VERSION = 48;

// The organisms that have a store of their own, each holding the collection
// as the dashboard received it.
const ORGANISMS = [
  'styphi',
  'kpneumo',
  'ngono',
  'ecoli',
  'decoli',
  'shige',
  'senterica',
  'sentericaints',
  'saureus',
  'strepneumo',
] as const;

/**
 * The derived caches, and the version each one is on.
 *
 * The version is part of the store's name, so bumping one retires every
 * browser's copy of that cache and leaves the others alone — cheaper than a
 * DB_VERSION bump, which wipes all of them. Changing a number here is the
 * whole job: the store list below and the call sites in Dashboard.js both read
 * it through `derivedStore`, so a bump cannot leave one of them behind. It
 * did, for every cache at once, until this was shared.
 */
export const DERIVED_STORE_VERSIONS = {
  // v4: the per-entry drug objects no longer carry an entry for a drug that
  // scored zero, so the stored objects are a fraction of the size. Bumped
  // rather than left alone because a browser that has visited would otherwise
  // keep serving the v3 objects it already has, and never see the saving.
  map: 'v4',
  map_regions: 'v4',
  genotype: 'v5',
  years: 'v3',
  drugs_countries: 'v5',
  drugs_regions: 'v5',
} as const;

export type DerivedStoreKind = keyof typeof DERIVED_STORE_VERSIONS;

/**
 * The store name for one organism's derived cache.
 *
 * @param organism AMRnet organism key.
 * @param kind Which derived cache.
 * @returns The versioned store name, as the schema declares it.
 */
export const derivedStore = (organism: string, kind: DerivedStoreKind) =>
  `${organism}_${kind}_${DERIVED_STORE_VERSIONS[kind]}`;

// The K. pneumoniae convergence plot keeps one cache per grouping variable,
// because the grouping is what the aggregation is over.
const CONVERGENCE_VARIABLES = ['COUNTRY_ONLY', 'DATE', 'GENOTYPE', 'cgST', 'Sublineage'] as const;

/**
 * The convergence cache for one grouping variable.
 *
 * @param organism AMRnet organism key.
 * @param variable The grouping variable.
 * @returns The store name.
 */
export const convergenceStore = (organism: string, variable: string) => `${organism}_convergence_${variable}`;

// List of all stores used by the app. Generated, so that asking for a store
// and declaring it cannot disagree.
const OBJECT_STORES = [
  ...ORGANISMS,
  ...ORGANISMS.flatMap(organism =>
    (Object.keys(DERIVED_STORE_VERSIONS) as DerivedStoreKind[]).map(kind => derivedStore(organism, kind)),
  ),
  // Organism-specific caches, which carry no version in their name.
  'styphi_sets',
  'kpneumo_ko',
  'kpneumo_ko_years',
  'kpneumo_convergence',
  ...CONVERGENCE_VARIABLES.map(variable => convergenceStore('kpneumo', variable)),
  'ngono_ngmast',
  'unr',
];

// Main organism stores used with typed helpers

// Initialize the database (singleton pattern)
let dbPromise: Promise<IDBPDatabase> | null = null;

export const initDB = async () => {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Remove all existing object stores if needed (essentially clearing the cache)
        Array.from(db.objectStoreNames).forEach(storeName => {
          db.deleteObjectStore(storeName);
        });

        // Base organism stores that benefit from a DATE index for range queries
        const ORGANISM_STORES = new Set([
          'styphi',
          'kpneumo',
          'ngono',
          'ecoli',
          'decoli',
          'shige',
          'senterica',
          'sentericaints',
          'saureus',
          'strepneumo',
        ]);

        // Recreate object stores with the updated schema
        OBJECT_STORES.forEach(store => {
          if (!db.objectStoreNames.contains(store)) {
            const os = db.createObjectStore(store, { keyPath: 'id', autoIncrement: true });

            if (ORGANISM_STORES.has(store)) {
              // DATE index for fast year-range filtering on every organism
              os.createIndex('dateIndex', 'DATE', { unique: false });

              if (store === 'styphi') {
                // Composite index for styphi which also filters by TRAVEL
                os.createIndex('travelDateIndex', ['TRAVEL', 'DATE'], { unique: false });
              }
            }
          }
        });
      },

      // Without these, a version bump can hang the dashboard outright. An
      // upgrade cannot start while any other connection is still open on the
      // old version, so a second AMRnet tab left open across a release leaves
      // the new one waiting on openDB forever: no error, no request, just
      // "Thanks for your patience" on a page that never loads.
      //
      // `blocking` fires on the OLD connection when a newer one wants to
      // upgrade, so closing it there is what lets the upgrade through. The
      // tab that closes its connection loses the cache it was using, which is
      // the right trade: it would have been wiped by the upgrade anyway.
      blocking(_currentVersion, _blockedVersion, event) {
        (event.target as IDBDatabase | null)?.close();
      },

      // Fires on the NEW connection when something else is still holding the
      // old one. Nothing to do but say so: `blocking` above closes the other
      // side, so this is the window where that has not happened yet.
      blocked(currentVersion, blockedVersion) {
        console.warn(
          `amrnetdb: upgrade from ${currentVersion} to ${blockedVersion} is waiting on another tab. ` +
            'Close any other AMRnet tab to let it through.',
        );
      },

      // The browser can drop the connection under storage pressure. Clearing
      // the singleton means the next call reopens instead of awaiting a
      // promise that will never settle.
      terminated() {
        dbPromise = null;
      },
    });
  }
  return dbPromise;
};

// Helper function to get the database instance
const getDB = async () => {
  return await initDB();
};
// Validate store name
const isValidStore = (storeName: string): boolean => OBJECT_STORES.includes(storeName);

// Add compression utility function
export const decompressResponse = async (response: Response) => {
  const data = await response.json();

  // Check if the response was compressed with compress-json
  const compressionType = response.headers.get('X-Compression');

  if (compressionType === 'compress-json') {
    try {
      return compressJson.decompress(data);
    } catch (error) {
      console.warn('Failed to decompress response, using as-is:', error);
      return data;
    }
  }

  return data;
};

// Add an item to a specific store
export const addItem = async (storeName: string, item: any): Promise<any> => {
  const db = await getDB();
  return db.put(storeName, item);
};

// Get all items from a specific store
export const getItems = async (storeName: string): Promise<any> => {
  if (!isValidStore(storeName)) {
    console.warn(`Invalid object store name: ${storeName}`);
    return [];
  }
  try {
    const db = await getDB();
    return await db.getAll(storeName);
  } catch (error) {
    console.error(`Error getting items from ${storeName}:`, error);
    return [];
  }
};

// Get a single item by its ID
export const getItem = async (storeName: string, id: number): Promise<any> => {
  try {
    const db = await getDB();
    return await db.get(storeName, id);
  } catch (error) {
    console.error(`Error getting item ${id} from ${storeName}:`, error);
    return null;
  }
};

// Delete an item by its ID
export const deleteItem = async (storeName: string, id: number): Promise<void> => {
  try {
    const db = await getDB();
    await db.delete(storeName, id);
  } catch (error) {
    console.error(`Error deleting item ${id} from ${storeName}:`, error);
  }
};

export const bulkAddItems = async (storeName: string, items: any, clearStore: boolean = true) => {
  if (!isValidStore(storeName)) {
    console.warn(`Invalid object store name: ${storeName}`);
    return;
  }

  try {
    const db = await getDB();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);

    if (clearStore) {
      await store.clear();
    }

    // Defensive handling: allow passing the whole paginated payload
    // e.g., { data: [...], pagination: {...} }
    if (items == null) {
      await tx.done;
      return;
    }

    // If caller passed a sentinel string (e.g. '__PROCESSED_FROM_IDB__'), ignore
    if (typeof items === 'string') {
      await tx.done;
      return;
    }

    // If an object with .data array was provided, use that array
    if (!Array.isArray(items) && typeof items === 'object' && items.data && Array.isArray(items.data)) {
      // eslint-disable-next-line no-param-reassign
      items = items.data;
    }

    // If a single object was passed, wrap it to store as one record
    if (!Array.isArray(items)) {
      items = [items];
    }

    const BATCH_SIZE = 2000;
    let successCount = 0;
    let failureCount = 0;

    // Commit in batches: each batch opens its own transaction so the browser
    // doesn't keep a single giant transaction alive for 100k+ records.
    await tx.done; // close the initial (possibly clear-only) transaction first

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE);
      const batchTx = db.transaction(storeName, 'readwrite');
      const batchStore = batchTx.objectStore(storeName);

      const results = await Promise.allSettled(
        batch.map((originalItem: any) => batchStore.put(Object.assign({}, originalItem))),
      );

      await batchTx.done;

      for (const r of results) {
        if (r.status === 'fulfilled') successCount++;
        else {
          failureCount++;
          console.warn(`Failed to put item into ${storeName}:`, r.reason);
        }
      }
    }

    console.info(
      `bulkAddItems summary for store ${storeName}: attempted=${successCount + failureCount}, success=${successCount}, failure=${failureCount}`,
    );
  } catch (error) {
    console.error(`Error bulk adding items to ${storeName}:`, error);
  }
};

export const hasItems = async (storeName: string): Promise<boolean> => {
  const db = await getDB();
  const count = await db.count(storeName);
  return count > 0;
};

export const filterItems = async (
  storeName: string,
  travel?: string,
  startDate?: number,
  endDate?: number,
): Promise<any[]> => {
  try {
    const db = await getDB();
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);

    // Use composite travelDateIndex for styphi (travel + date range)
    if (storeName === 'styphi' && travel !== undefined) {
      let index: any;
      try {
        index = store.index('travelDateIndex');
      } catch (_e) {
        // Older DB version without index — fall through to date scan below
      }
      if (index) {
        const range =
          startDate !== undefined && endDate !== undefined
            ? IDBKeyRange.bound([travel, startDate], [travel, endDate])
            : undefined;
        const results: any[] = [];
        for await (const cursor of index.iterate(range)) {
          results.push(cursor.value);
        }
        return results;
      }
    }

    // Use dateIndex for all organism stores when filtering by date range
    if (startDate !== undefined && endDate !== undefined) {
      let index: any;
      try {
        index = store.index('dateIndex');
      } catch (_e) {
        // Older DB version without index — fall through to full scan
      }
      if (index) {
        const range = IDBKeyRange.bound(startDate, endDate);
        const results: any[] = [];
        for await (const cursor of index.iterate(range)) {
          // Apply in-memory travel filter if needed (only styphi has TRAVEL field)
          if (travel === undefined || cursor.value?.TRAVEL === travel) {
            results.push(cursor.value);
          }
        }
        return results;
      }
    }

    // Final fallback: full table scan (no indexes available or no filters applied)
    const all: any[] = await store.getAll();
    return all.filter(item => {
      const dateOk =
        startDate !== undefined && endDate !== undefined ? item?.DATE >= startDate && item?.DATE <= endDate : true;
      const travelOk = travel !== undefined ? item?.TRAVEL === travel : true;
      return dateOk && travelOk;
    });
  } catch (error) {
    console.error('Error filtering items:', error);
    return [];
  }
};
