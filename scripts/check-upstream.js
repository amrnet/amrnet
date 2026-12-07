#!/usr/bin/env node
/**
 * Record how much data is available upstream, for the curation page.
 *
 * This is the scheduled half of the curator's loop: it runs on its own,
 * monthly by default, so that a curator opening the page already knows whether
 * there is anything to do rather than waiting on a download to find out.
 *
 * Usage:
 *
 *   # check everything that has credentials configured
 *   node scripts/check-upstream.js
 *
 *   # check named organisms only
 *   node scripts/check-upstream.js --organisms kpneumo,styphi
 *
 *   # print what it would write, touching no database
 *   node scripts/check-upstream.js --dry-run
 *
 * Needs MONGODB_URI, and the upstream credentials for whatever it checks:
 * PATHOGENWATCH_API_KEY, ENTEROBASE_API_TOKEN, ENTEROBASE_ECOLI_API_TOKEN.
 * An organism whose credential is missing is reported and skipped, not
 * guessed at — a check that cannot run leaves the page saying "never checked",
 * which is the truth.
 */

import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { CURATABLE_ORGANISMS, CURATOR_DB } from '../config/curators.js';
import { countUpstream } from '../engine/download/index.js';
import { collectionFor } from '../shared/organismCollections.js';

/** Collection the curation page reads these from. */
const UPSTREAM_CHECKS = 'upstream_checks';

/**
 * Parse the command line.
 *
 * @param {string[]} argv Raw arguments.
 * @returns {{organisms: string[], dryRun: boolean}} Parsed options.
 */
function parseArgs(argv) {
  const options = { organisms: Object.keys(CURATABLE_ORGANISMS), dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dry-run') {
      options.dryRun = true;
    } else if (argv[i] === '--organisms') {
      const list = (argv[i + 1] ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const unknown = list.filter(o => !CURATABLE_ORGANISMS[o]);
      if (unknown.length > 0) {
        throw new Error(`unknown organism(s): ${unknown.join(', ')}`);
      }
      options.organisms = list;
      i += 1;
    }
  }
  return options;
}

/**
 * How many genomes are live for an organism right now.
 *
 * Stored alongside the upstream count so the check is self-contained: a
 * historical check says what the gap was when it ran, not what it would be
 * against today's data.
 *
 * @param {MongoClient} client Connected client.
 * @param {string} organism Organism key.
 * @returns {Promise<number>} Live genome count.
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
 * Run the checks.
 *
 * @returns {Promise<void>} Resolves when every organism has been tried.
 */
async function main() {
  const { organisms, dryRun } = parseArgs(process.argv.slice(2));

  const uri = process.env.MONGODB_URI;
  if (!uri && !dryRun) {
    throw new Error('MONGODB_URI is not set.');
  }

  const client = uri ? await MongoClient.connect(uri) : null;
  const checks = [];
  const skipped = [];

  try {
    for (const organism of organisms) {
      try {
        const check = await countUpstream(organism);
        check.liveCount = client ? await liveCount(client, organism) : null;
        checks.push(check);

        const count = check.upstreamCount === null ? 'no count available' : check.upstreamCount.toLocaleString('en-GB');
        console.log(`${organism}: ${count} upstream (${check.scope}), ${check.liveCount ?? '?'} live`);
        if (check.note) console.log(`  note: ${check.note}`);
      } catch (error) {
        skipped.push({ organism, reason: error.message });
        console.warn(`${organism}: skipped — ${error.message}`);
      }
    }

    if (dryRun) {
      console.log(`\nDry run: ${checks.length} check(s) not written.`);
    } else if (checks.length > 0) {
      await client.db(CURATOR_DB).collection(UPSTREAM_CHECKS).insertMany(checks);
      await client
        .db(CURATOR_DB)
        .collection(UPSTREAM_CHECKS)
        .createIndex({ organism: 1, checkedAt: -1 })
        .catch(() => {});
      console.log(`\nWrote ${checks.length} check(s) to ${CURATOR_DB}.${UPSTREAM_CHECKS}.`);
    }

    if (skipped.length > 0) {
      console.log(`Skipped ${skipped.length}: ${skipped.map(s => s.organism).join(', ')}.`);
    }
  } finally {
    await client?.close();
  }

  // A run where nothing could be checked is a failure, so a scheduler notices.
  if (checks.length === 0) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
