import fs from 'fs';
import { canCurateOrganism, CURATABLE_ORGANISMS } from '../config/curators.js';
import connectDB from '../config/db.js';
import { collectionFor } from '../shared/organismCollections.js';
import { requireCurator } from './curatorAuth.js';

/**
 * Which database the record editor is working on.
 *
 * The editor used to read one combined collection no matter who opened it.
 * It now takes an `organism` (query string or body) and works on that
 * organism's own database, with its own change log and upload buffer so that
 * one organism's snapshot is never diffed against another's records.
 *
 * With no organism the original combined-collection behaviour is kept, so
 * nothing that still calls the routes bare changes.
 */
const LEGACY = {
  organism: null,
  snapshotPath: './assets/database/previousDatabases.txt',
  cleanPath: './assets/database/lastClean.txt',
};

/**
 * Open the target's collection, or null if it does not exist.
 *
 * An absent collection must not look like an empty one: checkForChanges would
 * read that as every record being deleted.
 *
 * @param {{organism: string|null}} target Resolved target.
 * @param {string} combinedName Name of the legacy combined collection.
 * @returns {Promise<import('mongodb').Collection|null>} The collection or null.
 */
export async function openTargetCollection(target, combinedName) {
  const client = await connectDB();
  if (target.organism === null) {
    const db = client.db();
    const existing = await db.listCollections({ name: combinedName }).toArray();
    return existing.length > 0 ? db.collection(combinedName) : null;
  }
  const { dbName, collectionName } = collectionFor(target.organism);
  const db = client.db(dbName);
  const existing = await db.listCollections({ name: collectionName }).toArray();
  return existing.length > 0 ? db.collection(collectionName) : null;
}

/** First snapshot for an organism that has never been opened in the editor. */
function ensureFiles(target) {
  if (!fs.existsSync(target.snapshotPath)) {
    fs.writeFileSync(target.snapshotPath, JSON.stringify([{ data: {}, updatedAt: new Date().toISOString() }]));
  }
}

/**
 * Curator-gated middleware that resolves `req.recordsTarget`.
 *
 * Rejects an unknown organism with 400, and an organism outside the curator's
 * remit with 403.
 */
export function withRecordsTarget(req, res, next) {
  requireCurator(req, res, () => {
    const organism = req.query?.organism ?? req.body?.organism ?? null;
    if (organism === null || organism === '') {
      req.recordsTarget = LEGACY;
      return next();
    }
    if (typeof organism !== 'string' || !(organism in CURATABLE_ORGANISMS)) {
      return res.status(400).json({ Status: `Unknown organism '${String(organism)}'.` });
    }
    if (!canCurateOrganism(req.curator, organism)) {
      return res.status(403).json({ error: `Your account does not curate ${CURATABLE_ORGANISMS[organism]}.` });
    }
    req.recordsTarget = {
      organism,
      snapshotPath: `./assets/database/previousDatabases_${organism}.txt`,
      cleanPath: `./assets/database/lastClean_${organism}.txt`,
    };
    ensureFiles(req.recordsTarget);
    return next();
  });
}
