/**
 * The curation dashboard's API.
 *
 * Backs the page at #/admin: what is live for each organism in the signed-in
 * curator's remit, what the last upstream check found, and the release history
 * they can roll back to.
 *
 * What is real and what is not, as of this route being written:
 *
 *   live counts, release history, rollback   real, and working
 *   pending updates, publish                 real, from the release artifact
 *                                            the ingestion pipeline leaves in
 *                                            AMRNET_ARTIFACT_DIR; absent until
 *                                            a run has been synced there
 *   upstream counts                          read from the collection the
 *                                            scheduled check writes; empty
 *                                            until it has run
 *
 * The page is told which of those it is looking at, so it can say "not checked
 * yet" rather than show a zero that looks like an answer. Nothing here invents
 * a number.
 */

import express from 'express';
import { CURATABLE_ORGANISMS, CURATOR_DB } from '../../config/curators.js';
import connectDB from '../../config/db.js';
import { artifactDir, loadCandidate, pendingFor } from '../../engine/artifact/load.js';
import { describePipeline } from '../../engine/describe.js';
import { ORGANISM_SOURCE } from '../../engine/harmonise/columns.js';
import { listReleases, publish, rollback } from '../../engine/publish/index.js';
import { requireCurator, requireOrganismCurator } from '../../middleware/curatorAuth.js';
import { collectionFor } from '../../shared/organismCollections.js';

const router = express.Router();

/** Written by the scheduled upstream count job, once that exists. */
const UPSTREAM_CHECKS = 'upstream_checks';

/**
 * Organisms a curator may see, in the order the dashboard lists them.
 *
 * @param {object} curator Curator from the verified token.
 * @returns {string[]} Organism keys.
 */
function remitOf(curator) {
  const all = Object.keys(CURATABLE_ORGANISMS);
  if (curator?.role === 'admin') return all;
  const remit = Array.isArray(curator?.organisms) ? curator.organisms : [];
  return all.filter(organism => remit.includes(organism));
}

/**
 * How many genomes are live for an organism.
 *
 * Uses the collection's own metadata rather than counting documents: this runs
 * for every card on page load, and an exact count would scan collections of
 * several hundred thousand genomes to tell the curator a number they are about
 * to compare against a rough upstream total anyway.
 *
 * @param {import('mongodb').MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @returns {Promise<number>} Genome count, 0 when nothing is published.
 */
async function liveCount(client, organism) {
  const { dbName, collectionName } = collectionFor(organism);
  try {
    return await client.db(dbName).collection(collectionName).estimatedDocumentCount();
  } catch {
    return 0;
  }
}

/**
 * GET /api/admin/curation/overview
 *
 * One entry per organism in the curator's remit.
 */
router.get('/overview', requireCurator, async (req, res) => {
  try {
    const client = await connectDB();
    const admin = client.db(CURATOR_DB);
    const organisms = remitOf(req.curator);
    // Null when this server has no artifact directory, which makes every card
    // say "not harmonised yet" rather than fail the page.
    const artifacts = artifactDir();

    const cards = await Promise.all(
      organisms.map(async organism => {
        const [genomes, releases, upstream, pending] = await Promise.all([
          liveCount(client, organism),
          listReleases(client, organism),
          admin.collection(UPSTREAM_CHECKS).findOne({ organism }, { sort: { checkedAt: -1 } }),
          pendingFor(artifacts, organism),
        ]);

        const live = releases.find(entry => entry.live) || null;

        return {
          organism,
          label: CURATABLE_ORGANISMS[organism],
          source: ORGANISM_SOURCE[organism] === 'pathogenwatch' ? 'Pathogenwatch' : 'Enterobase',
          live: {
            genomes,
            version: live?.version ?? null,
            publishedAt: live?.publishedAt ?? null,
            publishedBy: live?.publishedBy ?? null,
            // True when genomes exist but no release recorded them: everything
            // published before the engine existed looks like this.
            unmanaged: genomes > 0 && live === null,
          },
          upstream: upstream
            ? {
                count: upstream.upstreamCount,
                checkedAt: upstream.checkedAt,
                source: upstream.source ?? null,
                // 'collection' means the count is this organism's alone and a
                // delta against the live total is meaningful. 'database' means
                // it covers every collection the download feeds, so the page
                // shows the figure but draws no difference from it.
                scope: upstream.scope ?? 'collection',
                covers: upstream.covers ?? [organism],
                approximate: Boolean(upstream.approximate),
                note: upstream.note ?? null,
              }
            : null,
          // Straight from the candidate's manifest: how many genomes it would
          // publish, how many it holds back and why, and the run it came from.
          // The run id goes to the page so a publish can name what it saw.
          pending,
          // What the engine does to this organism, read from the engine
          // itself: which columns harmonisation reads and adds, which rules
          // can exclude a genome, and how the catalogue stage sorts it.
          pipeline: describePipeline(organism),
          versions: releases.map(entry => ({
            version: entry.version,
            publishedAt: entry.publishedAt,
            publishedBy: entry.publishedBy,
            genomes: entry.genomes,
            live: Boolean(entry.live),
            restorable: Boolean(entry.archived) && !entry.live,
          })),
        };
      }),
    );

    // No curator identity here on purpose: the page already has it from
    // /api/admin/auth/me, and the token payload carries no `scope`, so
    // repeating it would have meant sending a half-filled copy.
    res.json({ organisms: cards });
  } catch (error) {
    console.error('curation/overview failed:', error.message);
    res.status(500).json({ error: 'Could not read the curation status.' });
  }
});

/**
 * The two routes that change what is live, both gated on the curator's remit
 * so that nobody can publish or roll back an organism they do not curate:
 *
 *   POST /api/admin/curation/:organism/publish   publish the pending candidate
 *   POST /api/admin/curation/:organism/rollback  restore an earlier version
 */
for (const organism of Object.keys(CURATABLE_ORGANISMS)) {
  /**
   * Publish the candidate release the ingestion pipeline left behind.
   *
   * The body names the run the curator was looking at, and a different one on
   * disk is a conflict rather than a silent substitution: the sync can land
   * between the page loading and the button being pressed, and what gets
   * published has to be what was reviewed.
   *
   * Nothing here parses or trusts the rows. loadCandidate checks every file
   * against the digest in its manifest first, so a truncated sync fails here
   * instead of becoming a release with genomes missing from it.
   */
  router.post(`/${organism}/publish`, requireOrganismCurator(organism), async (req, res) => {
    const runId = typeof req.body?.runId === 'string' ? req.body.runId.trim() : '';
    if (!runId) {
      return res.status(400).json({ error: 'The run being published must be named.' });
    }

    const dir = artifactDir();
    if (!dir) {
      return res.status(503).json({ error: 'This server has no artifact directory, so there is nothing to publish.' });
    }

    try {
      const release = await loadCandidate(dir, organism);

      if (release.manifest.runId !== runId) {
        return res.status(409).json({
          error: `The candidate changed while you were reading it: the page offered ${runId}, this server now holds ${release.manifest.runId}. Reload and review it again.`,
        });
      }

      const client = await connectDB();
      const published = await publish(client, {
        organism,
        rows: release.rows,
        publishedBy: req.curator.sub,
        artifact: release.artifact,
      });

      console.warn(`curation: ${req.curator.sub} published ${organism} v${published.version} from ${release.artifact}`);
      return res.json({
        published: {
          version: published.version,
          genomes: published.genomes,
          excluded: published.excluded,
          publishedAt: published.publishedAt,
          artifact: published.artifact,
        },
      });
    } catch (error) {
      // A missing candidate, a digest that does not match, and a run that
      // would publish nothing are all things the curator can act on. The rest
      // is a server fault and should not be described to them in detail.
      const expected =
        /no candidate release|does not match the manifest|the manifest says|refusing to publish 0 genomes/.test(
          error.message,
        );
      if (!expected) console.error(`curation/publish ${organism} failed:`, error.message);
      return res.status(expected ? 409 : 500).json({
        error: expected ? error.message.replace(/^(publish|loadCandidate): /, '') : 'The publish failed.',
      });
    }
  });

  router.post(`/${organism}/rollback`, requireOrganismCurator(organism), async (req, res) => {
    const version = Number(req.body?.version);
    if (!Number.isInteger(version)) {
      return res.status(400).json({ error: 'A version number is required.' });
    }

    try {
      const client = await connectDB();
      const restored = await rollback(client, { organism, version });
      console.warn(`curation: ${req.curator.sub} rolled ${organism} back to v${version}`);
      return res.json({
        restored: { version: restored.version, genomes: restored.genomes, publishedAt: restored.publishedAt },
      });
    } catch (error) {
      // These are the curator's mistakes, not server faults: no such version,
      // already live, pruned, data missing. Say which.
      const expected = /has no version|already live|has been pruned|data is missing/.test(error.message);
      if (!expected) console.error(`curation/rollback ${organism} failed:`, error.message);
      return res.status(expected ? 409 : 500).json({
        error: expected ? error.message.replace(/^rollback: /, '') : 'The rollback failed.',
      });
    }
  });
}

export default router;
