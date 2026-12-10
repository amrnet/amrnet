/**
 * Where each organism's genomes live.
 *
 * Every organism has its own MongoDB database, and the collection inside it is
 * not always named after the organism key — `sentericaints` lives in
 * `amrnetdb_ints`, `strepneumo` in `amrnetdb_spneumo`, and `unr` in a
 * collection with no prefix at all.
 *
 * This was copied out in both routes/api/api.js and routes/api/aggregations.js
 * before being moved here. The ingestion engine needs it too, to know what to
 * publish into, and a third copy would eventually publish an update into a
 * collection nothing reads.
 *
 * .. warning::
 *
 *    Key order is significant. routes/api/api.js builds its collection-counts
 *    response by zipping ``Object.keys()`` against a list of counts, so
 *    reordering these entries silently mislabels every count on the home page.
 *    Add new organisms at the end.
 *
 * Keep this file free of imports and of anything browser- or Node-specific.
 */

/** @type {Record<string, {dbName: string, collectionName: string}>} */
export const ORGANISM_COLLECTIONS = {
  styphi: { dbName: 'styphi', collectionName: 'amrnetdb_styphi' },
  kpneumo: { dbName: 'kpneumo', collectionName: 'amrnetdb_kpneumo' },
  ngono: { dbName: 'ngono', collectionName: 'amrnetdb_ngono' },
  ecoli: { dbName: 'ecoli', collectionName: 'amrnetdb_ecoli' },
  decoli: { dbName: 'decoli', collectionName: 'amrnetdb_decoli' },
  shige: { dbName: 'shige', collectionName: 'amrnetdb_shige' },
  senterica: { dbName: 'senterica', collectionName: 'amrnetdb_senterica' },
  sentericaints: { dbName: 'sentericaints', collectionName: 'amrnetdb_ints' },
  sentericaparatyphia: { dbName: 'sentericaparatyphia', collectionName: 'amrnetdb_spa' },
  unr: { dbName: 'unr', collectionName: 'unr' },
  saureus: { dbName: 'saureus', collectionName: 'amrnetdb_saureus' },
  strepneumo: { dbName: 'strepneumo', collectionName: 'amrnetdb_spneumo' },
};

/**
 * Where an organism's genomes live.
 *
 * @param {string} organism Organism key.
 * @returns {{dbName: string, collectionName: string}} Database and collection.
 * @throws {Error} When the organism is unknown, rather than returning
 *   undefined and letting a caller open a collection called "undefined".
 */
export function collectionFor(organism) {
  const entry = ORGANISM_COLLECTIONS[organism];
  if (!entry) {
    throw new Error(`collectionFor: unknown organism '${organism}'`);
  }
  return entry;
}
