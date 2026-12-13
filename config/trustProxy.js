/**
 * How many reverse proxies stand between a client and this app.
 *
 * nginx terminates TLS and proxies to the app on 127.0.0.1, so the client's
 * own address never reaches the socket: it arrives in X-Forwarded-For, and
 * Express only reads that header once it is told how far to trust it.
 *
 * Express counts hops from the RIGHT of X-Forwarded-For, and nginx is
 * configured with `$proxy_add_x_forwarded_for`, which appends the address it
 * saw to whatever the client sent. So with one trusted hop, a client that
 * forges `X-Forwarded-For: 1.2.3.4` produces `1.2.3.4, <real address>` and
 * Express still reads the real one. The forged entry sits to the left, where
 * it is ignored.
 *
 * That is why this number must not exceed the real count. Each extra hop
 * moves Express one position further left, into territory the client controls,
 * and a client that can choose its own req.ip can choose its own rate-limit
 * bucket and spend everyone else's budget — or escape its own.
 *
 * dev.amrnet.org resolves straight to the EC2 host where nginx runs, so one
 * hop is right there and is the default. A deployment with anything further in
 * front — a load balancer, a CDN — must set TRUST_PROXY_HOPS to match, or
 * req.ip will be wrong in the other direction and rate limiting will lump
 * unrelated clients together.
 *
 * @param {Record<string, string | undefined>} [env] Environment to read.
 * @returns {number} Hop count for Express's `trust proxy` setting.
 * @throws {Error} If TRUST_PROXY_HOPS is set to anything but a whole number ≥ 0.
 */
export function trustProxyHops(env = process.env) {
  const raw = String(env.TRUST_PROXY_HOPS ?? '').trim();
  if (raw === '') return 1;

  // Plain digits only. Number() would read '1e2' as 100 proxies and '0x2' as
  // 2, and a hop count arrived at by accident is exactly what this guards
  // against — the setting is only safe while it matches the deployment.
  if (!/^\d+$/.test(raw)) {
    throw new Error(
      `TRUST_PROXY_HOPS must be a whole number of proxies (0 or more), not '${raw}'. ` +
        'Set it to the number of proxies in front of the app, or leave it unset for one.',
    );
  }

  return Number(raw);
}
