/**
 * Where curator accounts live, and how their passwords are hashed.
 *
 * Kept free of project imports so that both the server and
 * scripts/seed-curator.js can read these without pulling in config/db.js,
 * which opens a connection pool as a side effect of being imported. The one
 * import is node:crypto, which opens nothing.
 */
import { createHash } from 'crypto';

/** Database holding AMRnet's own administrative collections. */
export const CURATOR_DB = 'amrnet_admin';

/** Collection holding curator accounts. */
export const CURATOR_COLLECTION = 'curators';

/**
 * bcrypt work factor for curator passwords.
 *
 * The seeding script and the login handler must agree on this: the login
 * handler compares an unknown username against a decoy hash generated at the
 * same cost, so that a wrong username and a wrong password take the same time.
 */
export const BCRYPT_ROUNDS = 12;

/**
 * Shortest password either the seeding script or the dashboard will store.
 *
 * Defined here so the script that hands out accounts and the endpoint that
 * replaces a password cannot disagree about what is acceptable.
 */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * How long an invitation stays usable, in hours.
 *
 * Long enough to survive a weekend and a time zone, short enough that a link
 * forwarded or left in an inbox stops working. The script that sends the
 * invitation and the endpoint that accepts it both read this, so a link can
 * never be accepted after the message said it had expired.
 */
export const SETUP_TOKEN_TTL_HOURS = 72;

/**
 * Hash an invitation token for storage.
 *
 * The token is 32 random bytes, so there is nothing to guess and no need for a
 * slow hash the way a password needs one; a single SHA-256 is enough and lets
 * the endpoint find the account by the token it was given. What matters is that
 * the database holds the hash and not the token, so a dump of the collection
 * cannot be used to claim an account.
 *
 * @param {string} token The token as it appears in the invitation link.
 * @returns {string} Hex-encoded SHA-256 of the token.
 */
export function hashSetupToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/**
 * The organism datasets a curator can be given responsibility for.
 *
 * The keys mirror `dbAndCollectionNames` in routes/api/api.js, which is what
 * the dashboard reads. `unr` is deliberately absent: it is a reference
 * collection, not a pathogen dataset anybody curates.
 *
 * The labels are what the admin dashboard and the seeding script show, so a
 * curator sees "K. pneumoniae" rather than "kpneumo".
 */
export const CURATABLE_ORGANISMS = {
  styphi: 'S. Typhi',
  kpneumo: 'K. pneumoniae',
  ngono: 'N. gonorrhoeae',
  ecoli: 'E. coli',
  decoli: 'Diarrhoeagenic E. coli',
  shige: 'Shigella + EIEC',
  senterica: 'S. enterica',
  sentericaints: 'S. enterica (invasive non-typhoidal)',
  saureus: 'S. aureus',
  strepneumo: 'S. pneumoniae',
};

/** Curator roles. An 'admin' curates every organism and approves promotions. */
export const CURATOR_ROLES = ['curator', 'admin'];

/**
 * Whether a curator may act on a given organism's data.
 *
 * Admins are not listed against individual organisms: they cover all of them,
 * which is how Louise can step in for any dataset without being named on each.
 *
 * @param {{ role?: string, organisms?: string[] }} curator Curator record or token payload.
 * @param {string} organism An organism key from CURATABLE_ORGANISMS.
 * @returns {boolean} True when the curator is responsible for that organism.
 */
export function canCurateOrganism(curator, organism) {
  if (!curator || !organism) {
    return false;
  }
  if (curator.role === 'admin') {
    return true;
  }
  return Array.isArray(curator.organisms) && curator.organisms.includes(organism);
}

/**
 * Validate and tidy a list of organism keys.
 *
 * @param {string[]|string} input Keys, as an array or a comma-separated string.
 * @returns {string[]} The keys, lowercased, de-duplicated and in a stable order.
 * @throws {Error} When a key is not a known organism.
 */
export function normaliseOrganisms(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(',');
  const keys = raw.map(k => String(k).trim().toLowerCase()).filter(Boolean);

  const unknown = keys.filter(k => !(k in CURATABLE_ORGANISMS));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown organism(s): ${unknown.join(', ')}. Valid keys: ${Object.keys(CURATABLE_ORGANISMS).join(', ')}`,
    );
  }

  // Keep CURATABLE_ORGANISMS order rather than the order they were typed, so
  // the stored list and anything rendered from it are stable.
  return Object.keys(CURATABLE_ORGANISMS).filter(k => keys.includes(k));
}
