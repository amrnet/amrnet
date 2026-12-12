/**
 * Tests for the `trust proxy` hop count.
 *
 * The parsing tests are ordinary unit tests. The ones below them stand up a
 * real Express app and make real requests through it, because the property
 * that matters is not what the number is but what Express does with it: which
 * entry of X-Forwarded-For becomes req.ip, and therefore which rate-limit
 * bucket a client lands in.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import express from 'express';
import { trustProxyHops } from './trustProxy.js';

/**
 * Serve one request through an app with the given hop count and report req.ip.
 *
 * @param {number} hops Value for Express's `trust proxy`.
 * @param {string | undefined} forwardedFor X-Forwarded-For to send, if any.
 * @returns {Promise<string>} The req.ip the app saw.
 */
async function ipSeenBy(hops, forwardedFor) {
  const app = express();
  app.set('trust proxy', hops);
  app.get('/whoami', (req, res) => res.json({ ip: req.ip }));

  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}/whoami`, {
      headers: forwardedFor === undefined ? {} : { 'X-Forwarded-For': forwardedFor },
    });
    const { ip } = await res.json();
    return ip;
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

describe('trustProxyHops', () => {
  it('defaults to the one nginx hop when the variable is unset', () => {
    assert.equal(trustProxyHops({}), 1);
  });

  it('treats blank and whitespace as unset', () => {
    assert.equal(trustProxyHops({ TRUST_PROXY_HOPS: '' }), 1);
    assert.equal(trustProxyHops({ TRUST_PROXY_HOPS: '   ' }), 1);
  });

  it('accepts a deployment with no proxy at all', () => {
    assert.equal(trustProxyHops({ TRUST_PROXY_HOPS: '0' }), 0);
  });

  it('accepts more hops, for a load balancer in front of nginx', () => {
    assert.equal(trustProxyHops({ TRUST_PROXY_HOPS: '2' }), 2);
  });

  for (const bad of ['abc', '-1', '1.5', 'true', '1e2', '0x2', '+1', '1 2']) {
    it(`refuses '${bad}' rather than guessing`, () => {
      assert.throws(() => trustProxyHops({ TRUST_PROXY_HOPS: bad }), /TRUST_PROXY_HOPS/);
    });
  }
});

describe('what Express does with the hop count', () => {
  // nginx is configured with `$proxy_add_x_forwarded_for`, so a client that
  // sends its own X-Forwarded-For does not replace the header: nginx appends
  // the address it actually saw to the right of whatever arrived. This is the
  // shape that reaches the app, with the forgery first and the truth last.
  const FORGED = '1.2.3.4';
  const REAL = '203.0.113.9';
  const nginxChain = `${FORGED}, ${REAL}`;

  it('reads the address nginx saw, not the one the client claimed', async () => {
    assert.equal(await ipSeenBy(trustProxyHops({}), nginxChain), REAL);
  });

  it('shows why the count must not be inflated: one hop too many trusts the forgery', async () => {
    // Not how we deploy — this is the failure mode the hop count guards
    // against, pinned so that raising the default has to break a test first.
    assert.equal(await ipSeenBy(2, nginxChain), FORGED);
  });

  it('ignores the header entirely when nothing is trusted', async () => {
    assert.equal(await ipSeenBy(0, nginxChain), '127.0.0.1');
  });

  it('falls back to the socket address when no header arrives', async () => {
    assert.equal(await ipSeenBy(trustProxyHops({}), undefined), '127.0.0.1');
  });
});
