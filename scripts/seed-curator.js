#!/usr/bin/env node
/**
 * Create, update, list and deactivate curator accounts for the admin dashboard.
 *
 * The dashboard has no self-service registration on purpose: curator accounts
 * can drop and rewrite the combined collection, so they are handed out by
 * someone with shell access to the server, not claimed from a web form.
 *
 * Usage:
 *
 *   # create or update an account, prompting for the password
 *   node scripts/seed-curator.js add --username lcerdeira --name "Louise Cerdeira"
 *
 *   # create one with a generated password (printed once, never stored)
 *   node scripts/seed-curator.js add --username newcurator --generate
 *
 *   # take the password from the environment instead of a prompt (for CI)
 *   CURATOR_PASSWORD='…' node scripts/seed-curator.js add --username ci --no-prompt
 *
 *   node scripts/seed-curator.js list
 *   node scripts/seed-curator.js deactivate --username olduser
 *   node scripts/seed-curator.js activate --username olduser
 *
 * Options for `add`:
 *   --username <name>   Login name. Lowercased. Required.
 *   --name <full name>  Display name shown in the dashboard. Defaults to username.
 *   --role <role>       'curator' (default) or 'admin'. Metadata only today.
 *   --generate          Generate a strong password and print it once.
 *   --no-prompt         Read the password from $CURATOR_PASSWORD.
 *
 * Needs MONGODB_URI in the environment (or .env), same as the server.
 */

import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import readline from 'readline';
import { BCRYPT_ROUNDS, CURATOR_COLLECTION, CURATOR_DB } from '../config/curators.js';

dotenv.config();

/** Shortest password we will store. Curators are few; make them long. */
const MIN_PASSWORD_LENGTH = 12;

/**
 * Parse `--flag value` and `--flag` style arguments.
 *
 * @param {string[]} argv Raw arguments after the command name.
 * @returns {Record<string, string|boolean>} Parsed options.
 */
function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      opts[key] = next;
      i++;
    } else {
      opts[key] = true;
    }
  }
  return opts;
}

/**
 * Ask for a password on the terminal without echoing it.
 *
 * @param {string} prompt Text to show.
 * @returns {Promise<string>} What was typed.
 */
function askHidden(prompt) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Not a terminal. Use --generate, or set CURATOR_PASSWORD and pass --no-prompt.'));
      return;
    }

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });

    // Silence readline's echo entirely, then write the prompt ourselves, so
    // the password never reaches the screen or the shell's scrollback.
    rl._writeToOutput = () => {};
    process.stdout.write(prompt);

    rl.question('', answer => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

/**
 * Generate a password strong enough that nobody needs to think about it.
 *
 * @returns {string} A 24-character URL-safe password.
 */
function generatePassword() {
  return crypto.randomBytes(18).toString('base64url');
}

/**
 * Open a connection to the curator collection.
 *
 * Uses the mongodb driver directly rather than config/db.js, which starts a
 * pool and a retry loop meant for the long-lived server process.
 *
 * @returns {Promise<{ client: import('mongodb').MongoClient, col: import('mongodb').Collection }>} Client and collection.
 */
async function openCollection() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set. Put it in .env or the environment.');
  }
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, family: 4 });
  await client.connect();
  const col = client.db(CURATOR_DB).collection(CURATOR_COLLECTION);
  // One account per username, enforced by the database rather than by this
  // script, so a second copy of it cannot create a duplicate.
  await col.createIndex({ username: 1 }, { unique: true });
  return { client, col };
}

/**
 * Resolve the password to store for an `add`.
 *
 * @param {Record<string, string|boolean>} opts Parsed options.
 * @returns {Promise<{ password: string, generated: boolean }>} The password and whether it was generated.
 */
async function resolvePassword(opts) {
  if (opts.generate) {
    return { password: generatePassword(), generated: true };
  }

  if (opts['no-prompt']) {
    const fromEnv = process.env.CURATOR_PASSWORD;
    if (!fromEnv) {
      throw new Error('--no-prompt was given but CURATOR_PASSWORD is not set.');
    }
    return { password: fromEnv, generated: false };
  }

  const first = await askHidden('Password: ');
  const second = await askHidden('Confirm password: ');
  if (first !== second) {
    throw new Error('The two passwords do not match.');
  }
  return { password: first, generated: false };
}

/**
 * Create or update one curator account.
 *
 * @param {Record<string, string|boolean>} opts Parsed options.
 * @returns {Promise<void>} Resolves when the account is written.
 */
async function addCurator(opts) {
  const username = String(opts.username || '')
    .toLowerCase()
    .trim();
  if (!username) {
    throw new Error('--username is required.');
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new Error('--username must be 3-40 characters of a-z, 0-9, dot, underscore or hyphen.');
  }

  const role = String(opts.role || 'curator');
  if (!['curator', 'admin'].includes(role)) {
    throw new Error("--role must be 'curator' or 'admin'.");
  }

  const { password, generated } = await resolvePassword(opts);
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const now = new Date().toISOString();

  const { client, col } = await openCollection();
  try {
    const existing = await col.findOne({ username });
    await col.updateOne(
      { username },
      {
        $set: {
          username,
          name: String(opts.name || existing?.name || username),
          role,
          password_hash: passwordHash,
          active: true,
          updated_at: now,
        },
        $setOnInsert: { created_at: now, last_login_at: null },
      },
      { upsert: true },
    );

    console.log(`${existing ? 'Updated' : 'Created'} curator "${username}" (role: ${role}).`);
    if (generated) {
      console.log('');
      console.log(`  Password: ${password}`);
      console.log('');
      console.log('  This is the only time it is shown. Send it to the curator over a');
      console.log('  channel you trust, and ask them to change it by re-running this');
      console.log('  script, or replace it if it leaks.');
    }
  } finally {
    await client.close();
  }
}

/**
 * Print every curator account, without password hashes.
 *
 * @returns {Promise<void>} Resolves when the list is printed.
 */
async function listCurators() {
  const { client, col } = await openCollection();
  try {
    const curators = await col
      .find({}, { projection: { password_hash: 0 } })
      .sort({ username: 1 })
      .toArray();
    if (curators.length === 0) {
      console.log('No curator accounts yet. Create one with:');
      console.log('  node scripts/seed-curator.js add --username <name> --generate');
      return;
    }
    console.log(`${curators.length} curator account(s):`);
    for (const c of curators) {
      const state = c.active ? 'active' : 'INACTIVE';
      const seen = c.last_login_at ? `last signed in ${c.last_login_at}` : 'never signed in';
      console.log(`  ${c.username.padEnd(20)} ${String(c.role || 'curator').padEnd(8)} ${state.padEnd(9)} ${seen}`);
    }
  } finally {
    await client.close();
  }
}

/**
 * Turn an account on or off without deleting it, so the audit trail survives.
 *
 * @param {Record<string, string|boolean>} opts Parsed options.
 * @param {boolean} active Target state.
 * @returns {Promise<void>} Resolves when the account is updated.
 */
async function setActive(opts, active) {
  const username = String(opts.username || '')
    .toLowerCase()
    .trim();
  if (!username) {
    throw new Error('--username is required.');
  }

  const { client, col } = await openCollection();
  try {
    const result = await col.updateOne({ username }, { $set: { active, updated_at: new Date().toISOString() } });
    if (result.matchedCount === 0) {
      throw new Error(`No curator named "${username}".`);
    }
    console.log(`Curator "${username}" is now ${active ? 'active' : 'inactive'}.`);
  } finally {
    await client.close();
  }
}

/**
 * Entry point.
 *
 * @returns {Promise<void>} Resolves when the command finishes.
 */
async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const opts = parseArgs(rest);

  switch (command) {
    case 'add':
      await addCurator(opts);
      break;
    case 'list':
      await listCurators();
      break;
    case 'deactivate':
      await setActive(opts, false);
      break;
    case 'activate':
      await setActive(opts, true);
      break;
    default:
      console.log('Usage: node scripts/seed-curator.js <add|list|deactivate|activate> [options]');
      console.log('');
      console.log('  add         --username <name> [--name "Full Name"] [--role curator|admin]');
      console.log('              [--generate | --no-prompt]');
      console.log('  list');
      console.log('  deactivate  --username <name>');
      console.log('  activate    --username <name>');
      console.log('');
      console.log('See the comment at the top of this file for details.');
      process.exitCode = command ? 1 : 0;
  }
}

main().catch(error => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
