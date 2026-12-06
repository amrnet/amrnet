/**
 * Where curator accounts live, and how their passwords are hashed.
 *
 * Kept in its own module with no imports so that both the server and
 * scripts/seed-curator.js can read these without pulling in config/db.js,
 * which opens a connection pool as a side effect of being imported.
 */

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
