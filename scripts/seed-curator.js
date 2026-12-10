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
 *   node scripts/seed-curator.js add --username kholt --name "Kat Holt" \
 *     --organisms kpneumo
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
 *   --role <role>       'curator' (default) or 'admin'. An admin curates every
 *                       organism and does not need --organisms.
 *   --organisms <list>  Comma-separated organism keys this curator is
 *                       responsible for, e.g. 'saureus,strepneumo'. Required
 *                       for a new curator; an admin covers all of them.
 *   --send              Email the invitation through Amazon SES instead of
 *                       printing the link, so the link is never displayed.
 *   --from <address>    Sending address for --send. Must be verified in SES.
 *                       Defaults to amrnetdashboard@gmail.com.
 *   --region <region>   AWS region SES is set up in. Defaults to us-east-1.
 *   --generate          Generate a strong password and print it once.
 *   --no-prompt         Read the password from $CURATOR_PASSWORD.
 *
 * Organism keys: styphi, kpneumo, ngono, ecoli, decoli, shige, senterica,
 * sentericaints, saureus, strepneumo.
 *
 * Needs MONGODB_URI in the environment (or .env), same as the server.
 */

import bcrypt from 'bcryptjs';
import { buildInvitationMessage, sendInvitationEmail } from './invitationEmail.js';
import crypto from 'crypto';
import dotenv from 'dotenv';
import readline from 'readline';
import {
  BCRYPT_ROUNDS,
  CURATABLE_ORGANISMS,
  CURATOR_COLLECTION,
  CURATOR_DB,
  MIN_PASSWORD_LENGTH,
  normaliseOrganisms,
  hashSetupToken,
  SETUP_TOKEN_TTL_HOURS,
} from '../config/curators.js';

dotenv.config();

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

    // Echo the prompt but not what is typed after it, so the password never
    // reaches the screen or the shell's scrollback.
    //
    // The muting has to start *after* readline has drawn the prompt. Silencing
    // output first and writing the prompt by hand does not work: readline
    // redraws the line when question() runs, which wipes the prompt and leaves
    // the terminal apparently hung on a command that is really just waiting.
    let muted = false;
    rl._writeToOutput = str => {
      if (!muted) rl.output.write(str);
    };

    rl.question(prompt, answer => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });

    muted = true;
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

  const { client, col } = await openCollection();
  try {
    const existing = await col.findOne({ username });

    // Resolve the scope before asking for a password, so a bad organism key
    // is reported straight away rather than after the prompts.
    //
    // An admin covers every organism, so storing a list would only go stale.
    // For a curator the scope decides which datasets they can touch, so a new
    // account has to name them rather than silently getting none; re-running
    // `add` without --organisms keeps whatever they already had.
    let organisms = [];
    if (role === 'curator') {
      if (opts.organisms !== undefined) {
        organisms = normaliseOrganisms(opts.organisms === true ? '' : opts.organisms);
      } else if (existing) {
        organisms = existing.organisms || [];
      }
      if (organisms.length === 0) {
        throw new Error(
          '--organisms is required for a curator. Valid keys: ' + Object.keys(CURATABLE_ORGANISMS).join(', '),
        );
      }
    }

    const { password, generated } = await resolvePassword(opts);
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now = new Date().toISOString();

    await col.updateOne(
      { username },
      {
        $set: {
          username,
          name: String(opts.name || existing?.name || username),
          role,
          organisms,
          password_hash: passwordHash,
          active: true,
          updated_at: now,
          // A generated password was read by whoever relayed it, so the
          // account is useless until the curator replaces it: every endpoint
          // but change-password refuses the session. A password the curator
          // typed here is already theirs, so it is not forced.
          must_change_password: generated,
        },
        $setOnInsert: { created_at: now, last_login_at: null },
      },
      { upsert: true },
    );

    const scope = role === 'admin' ? 'all organisms' : organisms.map(o => CURATABLE_ORGANISMS[o]).join(', ');
    console.log(`${existing ? 'Updated' : 'Created'} curator "${username}" (role: ${role}; ${scope}).`);
    if (generated) {
      console.log('');
      console.log(`  Password: ${password}`);
      console.log('');
      console.log('  This is the only time it is shown. Send it to the curator over a');
      console.log('  channel you trust. They must set their own password the first time');
      console.log('  they sign in — until they do, the dashboard refuses the session.');
    }
  } finally {
    await client.close();
  }
}

/**
 * Invite a curator: create the account and mint a one-time link that lets them
 * choose their own first password.
 *
 * No password is generated here, so none is ever read by whoever sends the
 * invitation, written in an email, or left in an inbox. The account is stored
 * with a password hash of random bytes nobody holds, which makes signing in
 * impossible until the link is used: the hash is a real bcrypt hash, so the
 * login handler behaves normally and simply never matches.
 *
 * Re-running this for an existing account replaces any unused link, which is
 * how a lost or expired invitation is reissued. It does not touch a password
 * the curator has already set.
 *
 * @param {object} opts Parsed command-line options.
 * @returns {Promise<void>} Resolves once the invitation is stored and printed.
 */
async function inviteCurator(opts) {
  const username = String(opts.username || '')
    .toLowerCase()
    .trim();
  if (!username) {
    throw new Error('--username is required.');
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new Error('--username must be 3-40 characters of a-z, 0-9, dot, underscore or hyphen.');
  }

  const email = String(opts.email || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('--email is required and must be an address.');
  }

  const role = String(opts.role || 'curator');
  if (!['curator', 'admin'].includes(role)) {
    throw new Error("--role must be 'curator' or 'admin'.");
  }

  const baseUrl = String(opts.baseUrl || opts['base-url'] || 'https://dev.amrnet.org').replace(/\/+$/, '');

  const { client, col } = await openCollection();
  try {
    const existing = await col.findOne({ username });

    let organisms = [];
    if (role === 'curator') {
      if (opts.organisms !== undefined) {
        organisms = normaliseOrganisms(opts.organisms === true ? '' : opts.organisms);
      } else if (existing) {
        organisms = existing.organisms || [];
      }
      if (organisms.length === 0) {
        throw new Error(
          '--organisms is required for a curator. Valid keys: ' + Object.keys(CURATABLE_ORGANISMS).join(', '),
        );
      }
    }

    // The token goes in the link; only its hash is stored.
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SETUP_TOKEN_TTL_HOURS * 3600 * 1000).toISOString();
    const now = new Date().toISOString();

    const set = {
      username,
      name: String(opts.name || existing?.name || username),
      email,
      role,
      organisms,
      active: true,
      updated_at: now,
      setup_token_hash: hashSetupToken(token),
      setup_token_expires_at: expiresAt,
    };

    // Only for an account that has never had a password. Re-inviting somebody
    // who already set one must not lock them out of it.
    if (!existing?.password_hash) {
      set.password_hash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS);
      set.must_change_password = true;
    }

    await col.updateOne(
      { username },
      { $set: set, $setOnInsert: { created_at: now, last_login_at: null } },
      { upsert: true },
    );

    const scope = role === 'admin' ? 'all organisms' : organisms.map(o => CURATABLE_ORGANISMS[o]).join(', ');
    const link = `${baseUrl}/admin/set-password?token=${token}`;
    console.log(`${existing ? 'Re-invited' : 'Invited'} "${username}" <${email}> (role: ${role}; ${scope}).`);

    if (opts.send) {
      // The link is never printed in this mode: it goes from here into the
      // message and nowhere else, so it exists only in the curator's inbox.
      const from = String(opts.from || 'amrnetdashboard@gmail.com');
      const message = buildInvitationMessage({
        name: String(opts.name || username),
        username,
        scope,
        link,
        to: email,
        from,
        expiresHours: SETUP_TOKEN_TTL_HOURS,
      });
      const id = await sendInvitationEmail(message, opts.region);
      console.log(`  Emailed from ${from}. SES message id: ${id}`);
    } else {
      console.log('');
      console.log(`  ${link}`);
      console.log('');
      console.log(`  Good for ${SETUP_TOKEN_TTL_HOURS} hours, once. This is the only time it is shown.`);
      console.log('  Pass --send to email it instead, so it is never shown at all.');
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
      const scope = c.role === 'admin' ? 'all organisms' : (c.organisms || []).join(', ') || '(none)';
      console.log(`  ${c.username.padEnd(20)} ${String(c.role || 'curator').padEnd(8)} ${state.padEnd(9)} ${seen}`);
      console.log(`  ${''.padEnd(20)} curates: ${scope}`);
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
    case 'invite':
      await inviteCurator(opts);
      break;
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
      console.log('              [--organisms kpneumo,ngono] [--generate | --no-prompt]');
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
