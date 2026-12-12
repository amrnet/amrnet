import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import {
  BCRYPT_ROUNDS,
  CURATABLE_ORGANISMS,
  CURATOR_COLLECTION,
  CURATOR_DB,
  MIN_PASSWORD_LENGTH,
} from '../../config/curators.js';
import connectDB from '../../config/db.js';
import { acceptInvitation, findInvitation } from '../../middleware/curatorInvitations.js';
import {
  isCuratorAuthConfigured,
  requireCurator,
  requireCuratorForPasswordChange,
  signCuratorToken,
  TOKEN_TTL_SECONDS,
} from '../../middleware/curatorAuth.js';

const router = express.Router();

/**
 * A hash of a random value nobody can supply. When the username does not
 * exist we still run a full bcrypt comparison against this, so an unknown
 * username takes as long as a known one and the response time stops telling
 * an attacker which accounts are real. Generated at startup rather than
 * written as a literal, so it is always a valid hash at the current rounds.
 */
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS);

// Sign-in is the one endpoint that turns a guess into access, so it is the one
// that needs a budget. Ten attempts per quarter hour is generous for one
// curator and useless for guessing a password.
//
// The budget is per account, and deliberately not per address as well. Until
// `trust proxy` was set, req.ip was nginx's address on every request, so a key
// of account-plus-address was an account-only key in all but name — ten
// attempts per account per quarter hour, however many machines they came from.
// Now that req.ip is the real client, adding it back to the key would hand an
// attacker ten fresh attempts for every address they can reach the site from,
// which is the one guarantee here worth keeping. So the address is left out and
// the budget stays what it has always been in practice.
//
// What this does not stop is one address working through many accounts: each
// gets its own budget. Guarding that needs a second, per-address limiter on
// this route, which is a change of its own and not made here.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => String(req.body?.username || '').toLowerCase(),
  message: { error: 'Too many sign-in attempts. Please try again in a few minutes.' },
});

/**
 * Describe a curator's remit in words, for the dashboard to show as-is.
 *
 * Built here rather than in the client so that CURATABLE_ORGANISMS stays the
 * one place organism labels are written down.
 *
 * @param {string} role Curator role.
 * @param {string[]} organisms Organism keys.
 * @returns {string} Human-readable scope.
 */
function describeScope(role, organisms) {
  if (role === 'admin') {
    return 'all organisms';
  }
  const labels = (organisms || []).map(key => CURATABLE_ORGANISMS[key]).filter(Boolean);
  return labels.length > 0 ? labels.join(', ') : 'no organisms yet';
}

/**
 * Look up an active curator by username.
 *
 * @param {string} username Login name, matched case-insensitively.
 * @returns {Promise<object|null>} The curator document, or null.
 */
async function findCurator(username) {
  const client = await connectDB();
  const col = client.db(CURATOR_DB).collection(CURATOR_COLLECTION);
  return col.findOne({ username: String(username).toLowerCase().trim(), active: true });
}

// ─────────────────────────────────────────────────────────────
// GET /api/admin/auth/status — is sign-in available at all?
// ─────────────────────────────────────────────────────────────
// The dashboard calls this before showing its form so a misconfigured server
// says so plainly instead of rejecting every correct password.
router.get('/status', (_req, res) => {
  res.json({ configured: isCuratorAuthConfigured() });
});

// ─────────────────────────────────────────────────────────────
// POST /api/admin/auth/login — exchange credentials for a token
// ─────────────────────────────────────────────────────────────
router.post('/login', loginLimiter, async (req, res) => {
  if (!isCuratorAuthConfigured()) {
    return res.status(503).json({ error: 'Curator authentication is not configured on this server.' });
  }

  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  try {
    const curator = await findCurator(username);

    // Compare against a dummy hash when the account does not exist, so both
    // paths cost the same and the error below is the only signal either way.
    const ok = await bcrypt.compare(String(password), curator ? curator.password_hash : DUMMY_HASH);

    if (!curator || !ok) {
      // One message for "no such user" and "wrong password" — the client has
      // no business learning which usernames are real.
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }

    const { token, expiresIn } = signCuratorToken(curator);

    const client = await connectDB();
    await client
      .db(CURATOR_DB)
      .collection(CURATOR_COLLECTION)
      .updateOne({ _id: curator._id }, { $set: { last_login_at: new Date().toISOString() } });

    // Also set a cookie, which same-origin deployments can use instead of the
    // header. Cross-origin deployments fall back to the token in this body.
    res.cookie('amrnet_curator', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: TOKEN_TTL_SECONDS * 1000,
    });

    return res.json({
      token,
      expiresIn,
      curator: {
        username: curator.username,
        name: curator.name || curator.username,
        role: curator.role || 'curator',
        organisms: Array.isArray(curator.organisms) ? curator.organisms : [],
        scope: describeScope(curator.role, curator.organisms),
        // The client shows a change-password screen instead of the dashboard
        // while this is set; the server refuses every other endpoint anyway.
        mustChangePassword: Boolean(curator.must_change_password),
      },
    });
  } catch (error) {
    console.error('[Curator auth] Login failed:', error.message);
    return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

// ─────────────────────────────────────────────────────────────
// GET /api/admin/auth/me — confirm a stored token is still good
// ─────────────────────────────────────────────────────────────
router.get('/me', requireCurator, (req, res) => {
  res.json({
    curator: {
      username: req.curator.sub,
      name: req.curator.name,
      role: req.curator.role,
      organisms: req.curator.organisms || [],
      scope: describeScope(req.curator.role, req.curator.organisms),
      mustChangePassword: Boolean(req.curator.mustChangePassword),
    },
    expiresAt: new Date(req.curator.exp * 1000).toISOString(),
  });
});

// ─────────────────────────────────────────────────────────────
// POST /api/admin/auth/logout — clear the cookie
// ─────────────────────────────────────────────────────────────
// Bearer tokens are stateless, so the dashboard discarding its copy is what
// actually ends the session. This clears the cookie for same-origin setups.
router.post('/logout', (_req, res) => {
  res.clearCookie('amrnet_curator');
  res.json({ ok: true });
});

/**
 * POST /api/admin/auth/change-password
 *
 * Replace the password on the signed-in account. This is the one endpoint a
 * curator can reach while still on a password somebody else chose for them,
 * which is how the first-login change is enforced: the token says the
 * password must change, requireCurator refuses every other route, and this
 * one clears the flag.
 *
 * The current password is required even though the session is already
 * authenticated. A token left behind on a shared machine should not be enough
 * to lock the real curator out of their own account.
 */
router.post('/change-password', loginLimiter, requireCuratorForPasswordChange, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Both the current and the new password are required.' });
  }
  if (String(newPassword).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `The new password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }
  if (String(newPassword) === String(currentPassword)) {
    return res.status(400).json({ error: 'The new password must be different from the current one.' });
  }

  try {
    const curator = await findCurator(req.curator.sub);
    const ok = curator && (await bcrypt.compare(String(currentPassword), curator.password_hash));
    if (!ok) {
      return res.status(401).json({ error: 'The current password is incorrect.' });
    }

    const client = await connectDB();
    await client
      .db(CURATOR_DB)
      .collection(CURATOR_COLLECTION)
      .updateOne(
        { _id: curator._id },
        {
          $set: {
            password_hash: await bcrypt.hash(String(newPassword), BCRYPT_ROUNDS),
            must_change_password: false,
            password_changed_at: new Date().toISOString(),
          },
        },
      );

    // A fresh token, because the old one still carries mustChangePassword and
    // would keep the curator locked out of the dashboard they just unlocked.
    const { token, expiresIn } = signCuratorToken({ ...curator, must_change_password: false });
    res.cookie('amrnet_curator', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: TOKEN_TTL_SECONDS * 1000,
    });

    console.warn(`[Curator auth] ${curator.username} changed their password`);
    return res.json({
      token,
      expiresIn,
      curator: {
        username: curator.username,
        name: curator.name || curator.username,
        role: curator.role || 'curator',
        organisms: Array.isArray(curator.organisms) ? curator.organisms : [],
        scope: describeScope(curator.role, curator.organisms),
        mustChangePassword: false,
      },
    });
  } catch (error) {
    console.error('[Curator auth] Password change failed:', error.message);
    return res.status(500).json({ error: 'Could not change the password. Please try again.' });
  }
});

// An invitation link carries 32 random bytes, so there is nothing to guess and
// the budget is not what protects it. It is here so a flood of attempts cannot
// spend the server's bcrypt time, which is the expensive part of accepting one.
const setupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(req.ip),
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/**
 * GET /api/admin/auth/invitation/:token
 *
 * Whether a link can still be used, and who it is for, so the page can greet
 * the curator by name instead of asking them to choose a password into a form
 * that is already dead.
 */
router.get('/invitation/:token', setupLimiter, async (req, res) => {
  try {
    const col = (await connectDB()).db(CURATOR_DB).collection(CURATOR_COLLECTION);
    const { curator, reason } = await findInvitation(col, req.params.token);
    if (!curator) {
      return res.status(400).json({ valid: false, error: reason });
    }
    return res.json({
      valid: true,
      username: curator.username,
      name: curator.name || curator.username,
      role: curator.role || 'curator',
      scope: describeScope(curator.role, curator.organisms),
      minPasswordLength: MIN_PASSWORD_LENGTH,
      expiresAt: curator.setup_token_expires_at,
    });
  } catch (error) {
    console.error('[Curator auth] Invitation check failed:', error.message);
    return res.status(500).json({ valid: false, error: 'Could not check the link. Please try again.' });
  }
});

/**
 * POST /api/admin/auth/set-password
 *
 * Accept an invitation: the curator chooses their own first password, so no
 * password AMRnet generated ever travels by email or sits in an inbox. The
 * account is created without a usable one, which is why this route needs no
 * current password where /change-password does.
 */
router.post('/set-password', setupLimiter, async (req, res) => {
  const { token, password } = req.body || {};

  if (!token || !password) {
    return res.status(400).json({ error: 'The link and a new password are both required.' });
  }
  if (String(password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `The password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  try {
    const col = (await connectDB()).db(CURATOR_DB).collection(CURATOR_COLLECTION);
    const { curator, reason } = await findInvitation(col, token);
    if (!curator) {
      return res.status(400).json({ error: reason });
    }

    const spent = await acceptInvitation(col, curator, await bcrypt.hash(String(password), BCRYPT_ROUNDS));
    if (!spent) {
      return res.status(400).json({ error: 'This link is not valid. It may already have been used.' });
    }

    const { token: sessionToken, expiresIn } = signCuratorToken({ ...curator, must_change_password: false });
    res.cookie('amrnet_curator', sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: TOKEN_TTL_SECONDS * 1000,
    });

    console.warn(`[Curator auth] ${curator.username} accepted their invitation and set a password`);
    return res.json({
      token: sessionToken,
      expiresIn,
      curator: {
        username: curator.username,
        name: curator.name || curator.username,
        role: curator.role || 'curator',
        organisms: Array.isArray(curator.organisms) ? curator.organisms : [],
        scope: describeScope(curator.role, curator.organisms),
        mustChangePassword: false,
      },
    });
  } catch (error) {
    console.error('[Curator auth] Setting a first password failed:', error.message);
    return res.status(500).json({ error: 'Could not set the password. Please try again.' });
  }
});

export default router;
