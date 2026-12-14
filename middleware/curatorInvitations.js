/**
 * Inviting a curator, and accepting an invitation.
 *
 * Kept apart from routes/api/adminAuth.js so that it can be tested: importing
 * that router pulls in config/db.js, which opens a connection pool as a side
 * effect of being imported. Every function here takes the collection it should
 * work on, so importing this module connects to nothing.
 */
import { hashSetupToken } from '../config/curators.js';

/** Why an invitation link cannot be used. The wording reaches the curator. */
export const INVITATION_INVALID = 'This link is not valid. It may already have been used.';
export const INVITATION_EXPIRED = 'This link has expired. Ask for a new invitation.';
export const INVITATION_INACTIVE = 'This account is not active.';

/**
 * Find the account an unexpired invitation belongs to.
 *
 * A used link and a link that was never real give the same answer, because
 * accepting one removes the stored hash: there is nothing left to tell them
 * apart, and nothing a caller could usefully do with the difference.
 *
 * @param {import('mongodb').Collection} col The curators collection.
 * @param {string} token The token from the link.
 * @param {Date} [now] The moment to judge expiry against. For tests.
 * @returns {Promise<{curator: object|null, reason: string|null}>} The account,
 *   or why the link cannot be used.
 */
export async function findInvitation(col, token, now = new Date()) {
  if (!token) {
    return { curator: null, reason: INVITATION_INVALID };
  }

  const curator = await col.findOne({ setup_token_hash: hashSetupToken(token) });
  if (!curator) {
    return { curator: null, reason: INVITATION_INVALID };
  }
  if (!curator.setup_token_expires_at || new Date(curator.setup_token_expires_at) < now) {
    return { curator: null, reason: INVITATION_EXPIRED };
  }
  if (curator.active === false) {
    return { curator: null, reason: INVITATION_INACTIVE };
  }
  return { curator, reason: null };
}

/**
 * Accept an invitation: store the password the curator chose and spend the link.
 *
 * The filter repeats the token hash the invitation was found by, so two
 * requests racing on the same link cannot both win — the second matches
 * nothing, because the first removed it. A link is good once, and that is
 * enforced by the write rather than by checking first and writing after.
 *
 * @param {import('mongodb').Collection} col The curators collection.
 * @param {object} curator The account, as findInvitation returned it.
 * @param {string} passwordHash The bcrypt hash of the chosen password.
 * @returns {Promise<boolean>} True when this call was the one that spent it.
 */
export async function acceptInvitation(col, curator, passwordHash) {
  const result = await col.updateOne(
    { _id: curator._id, setup_token_hash: curator.setup_token_hash },
    {
      $set: {
        password_hash: passwordHash,
        must_change_password: false,
        password_changed_at: new Date().toISOString(),
      },
      $unset: { setup_token_hash: '', setup_token_expires_at: '' },
    },
  );
  return result.modifiedCount === 1;
}
