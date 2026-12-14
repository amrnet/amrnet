import jwt from 'jsonwebtoken';
import { canCurateOrganism, CURATABLE_ORGANISMS } from '../config/curators.js';

/**
 * Authentication for the curator admin dashboard.
 *
 * The admin endpoints behind this middleware drop and rewrite the whole
 * combined collection, so they are gated on a signed token rather than on
 * anything the browser can assert about itself.
 *
 * Like the AMRNET_ADMIN_KEY guard in routes/api/apiRegistration.js, this fails
 * closed: there is no default secret, and with AMRNET_JWT_SECRET unset every
 * protected endpoint answers 503 instead of silently accepting requests. A
 * signing key must never live in the source of a public repository.
 */

// Tokens are short-lived: a curator session lasts a working session, not a
// month. Re-authenticating is cheap; a leaked long-lived token is not.
export const TOKEN_TTL_SECONDS = 8 * 60 * 60; // 8 hours

export const TOKEN_ISSUER = 'amrnet';
export const TOKEN_AUDIENCE = 'amrnet-admin';

/** Minimum length we accept for the signing secret. */
const MIN_SECRET_LENGTH = 32;

/**
 * Read the JWT signing secret from the environment.
 *
 * @returns {string} The secret, or '' when it is unset or too weak to use.
 */
export function getJwtSecret() {
  const secret = process.env.AMRNET_JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    return '';
  }
  return secret;
}

/**
 * Whether curator authentication is usable on this server.
 *
 * @returns {boolean} True when a strong enough signing secret is configured.
 */
export function isCuratorAuthConfigured() {
  return getJwtSecret() !== '';
}

/**
 * Mint a session token for a curator.
 *
 * @param {object} curator Curator document from amrnet_admin.curators.
 * @param {string} curator.username Login name.
 * @param {string} [curator.name] Display name.
 * @param {string} [curator.role] Either 'curator' or 'admin'.
 * @param {string[]} [curator.organisms] Organism keys this curator is responsible for.
 * @returns {{ token: string, expiresIn: number }} Signed token and its lifetime in seconds.
 */
export function signCuratorToken(curator) {
  const secret = getJwtSecret();
  if (!secret) {
    throw new Error('AMRNET_JWT_SECRET is not configured');
  }

  const token = jwt.sign(
    {
      sub: curator.username,
      name: curator.name || curator.username,
      role: curator.role || 'curator',
      // The scope travels in the token so a per-organism check costs no
      // database round trip. It is therefore only as fresh as the session:
      // changing someone's organisms takes effect when they next sign in,
      // and deactivating an account is what revokes access immediately.
      organisms: Array.isArray(curator.organisms) ? curator.organisms : [],
      // Carried in the token so every protected endpoint can refuse a session
      // that has not yet replaced a password somebody else chose, without a
      // database round trip on each request.
      mustChangePassword: Boolean(curator.must_change_password),
    },
    secret,
    {
      algorithm: 'HS256',
      expiresIn: TOKEN_TTL_SECONDS,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    },
  );

  return { token, expiresIn: TOKEN_TTL_SECONDS };
}

/**
 * Pull the bearer token off a request.
 *
 * The dashboard is served from a different origin than the API in some
 * deployments, where a cookie would need SameSite=None plus a credentialed
 * CORS policy that the current wildcard `cors()` setup cannot express. So the
 * Authorization header is the transport. A cookie is still read as a fallback
 * for same-origin deployments.
 *
 * @param {import('express').Request} req Incoming request.
 * @returns {string} The token, or '' when there is none.
 */
function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim();
  }
  if (req.cookies && req.cookies.amrnet_curator) {
    return String(req.cookies.amrnet_curator);
  }
  return '';
}

/**
 * Verify a curator token.
 *
 * @param {string} token Raw JWT.
 * @returns {object|null} The decoded payload, or null when the token is not valid.
 */
export function verifyCuratorToken(token) {
  const secret = getJwtSecret();
  if (!secret || !token) {
    return null;
  }
  try {
    return jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
  } catch {
    // Expired, wrong signature, wrong issuer — all are simply "not authenticated".
    return null;
  }
}

/**
 * Express middleware: require a valid curator session.
 *
 * Attaches the decoded payload to `req.curator` on success.
 *
 * @param {import('express').Request} req Incoming request.
 * @param {import('express').Response} res Outgoing response.
 * @param {import('express').NextFunction} next Next handler.
 * @returns {void}
 */
export function requireCurator(req, res, next) {
  if (!isCuratorAuthConfigured()) {
    return res.status(503).json({
      error: 'Curator authentication is not configured on this server.',
    });
  }

  const payload = verifyCuratorToken(extractToken(req));
  if (!payload) {
    return res.status(401).json({ error: 'Sign in as a curator to use this endpoint.' });
  }

  // An account still on the password it was handed cannot do anything but
  // replace it. The password travelled over Slack or email to reach the
  // curator, so until they have chosen their own, the session is treated as
  // belonging to whoever read that message.
  if (payload.mustChangePassword) {
    return res.status(403).json({
      error: 'Set your own password before using the dashboard.',
      mustChangePassword: true,
    });
  }

  req.curator = payload;
  return next();
}

/**
 * Express middleware: accept a signed-in curator *including* one who still
 * has to change their password.
 *
 * Only the change-password endpoint uses this. Everything else goes through
 * requireCurator, which refuses such a session.
 *
 * @param {import('express').Request} req Request.
 * @param {import('express').Response} res Response.
 * @param {Function} next Next handler.
 * @returns {void}
 */
export function requireCuratorForPasswordChange(req, res, next) {
  if (!isCuratorAuthConfigured()) {
    return res.status(503).json({ error: 'Curator authentication is not configured on this server.' });
  }

  const payload = verifyCuratorToken(extractToken(req));
  if (!payload) {
    return res.status(401).json({ error: 'Sign in as a curator to use this endpoint.' });
  }

  req.curator = payload;
  return next();
}

/**
 * Express middleware factory: require a curator responsible for one organism.
 *
 * Sign-in alone is not enough for an action on a specific dataset. Each
 * curator owns named organisms, so the person who curates N. gonorrhoeae
 * cannot re-import K. pneumoniae by calling its endpoint directly. Admins
 * cover every organism.
 *
 * @param {string} organism An organism key from CURATABLE_ORGANISMS.
 * @returns {import('express').RequestHandler} Middleware enforcing that scope.
 */
export function requireOrganismCurator(organism) {
  if (!(organism in CURATABLE_ORGANISMS)) {
    // A typo here would silently create an endpoint nobody can ever reach, so
    // fail at startup instead of at request time.
    throw new Error(`requireOrganismCurator: unknown organism '${organism}'`);
  }

  return (req, res, next) =>
    requireCurator(req, res, () => {
      if (!canCurateOrganism(req.curator, organism)) {
        return res.status(403).json({
          error: `Your account does not curate ${CURATABLE_ORGANISMS[organism]}.`,
        });
      }
      return next();
    });
}

export default requireCurator;
