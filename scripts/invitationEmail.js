/**
 * The invitation email, and sending it through Amazon SES.
 *
 * Sending goes through the AWS CLI rather than an SDK or SMTP, for two
 * reasons: nothing new has to be installed, and there is no password. SES SMTP
 * would mean generating a long-lived credential and keeping it in .env, where
 * the Gmail app password would have gone; the CLI uses whatever IAM identity
 * the machine already has.
 *
 * The message is built by a pure function so the wording can be tested without
 * sending anything.
 */
import { execFile } from 'child_process';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';

const run = promisify(execFile);

/**
 * The invitation message, as SES wants it.
 *
 * It deliberately says what the link does and how long it lasts, and it does
 * not call itself urgent: a curator who was not expecting this should be able
 * to tell a real invitation from a phishing mail, and the one thing that helps
 * is saying plainly what it is and who it came from.
 *
 * @param {object} details The invitation.
 * @param {string} details.name The curator's display name.
 * @param {string} details.username Their login name.
 * @param {string} details.scope What they curate, in words.
 * @param {string} details.link The one-time link.
 * @param {string} details.to Their email address.
 * @param {string} details.from The sending address.
 * @param {number} details.expiresHours How long the link lasts.
 * @returns {object} Arguments for `aws sesv2 send-email`.
 */
export function buildInvitationMessage({ name, username, scope, link, to, from, expiresHours }) {
  const subject = 'Your AMRnet curation account';
  // The signature points at whichever AMRnet the invitation is for, not always
  // the public site. An invitation to the dev dashboard that signed off with
  // amrnet.org read as if the link were the wrong one — and production has no
  // admin area to go to, so sending anyone there would be a dead end.
  const site = siteOf(link);
  const text = [
    `Hello ${name},`,
    '',
    'You have been given a curator account on the AMRnet dashboard.',
    '',
    `  Username: ${username}`,
    `  You curate the DB: ${scope}`,
    '',
    'Choose your own password using the link below. It works once and lasts',
    `${expiresHours} hours. Nobody else has seen a password for this account, because`,
    'none was ever created for it.',
    '',
    `  ${link}`,
    '',
    'If the link has expired by the time you use it, reply to this message and',
    'a new one will be sent.',
    '',
    `AMRnet — ${site}`,
  ].join('\n');

  // Kept close to the plain text on purpose. A short, plain message is easier
  // to trust than a designed one, and the link is the only thing that matters.
  const html = [
    `<p>Hello ${escapeHtml(name)},</p>`,
    '<p>You have been given a curator account on the AMRnet dashboard.</p>',
    `<p><strong>Username:</strong> ${escapeHtml(username)}<br>`,
    `<strong>You curate the DB:</strong> ${escapeHtml(scope)}</p>`,
    `<p>Choose your own password using the link below. It works once and lasts ${expiresHours} hours.`,
    ' Nobody else has seen a password for this account, because none was ever created for it.</p>',
    `<p><a href="${escapeHtml(link)}">Set your password</a></p>`,
    '<p>If the link has expired by the time you use it, reply to this message and a new one will be sent.</p>',
    `<p>AMRnet — <a href="${escapeHtml(site)}">${escapeHtml(site.replace(/^https?:\/\//, ''))}</a></p>`,
  ].join('');

  return {
    FromEmailAddress: from,
    Destination: { ToAddresses: [to] },
    Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text }, Html: { Data: html } } } },
  };
}

/**
 * The link that accepts an invitation and sets a first password.
 *
 * The '/#/' is the whole point of this function existing. The client mounts a
 * HashRouter, so its routes live after the hash. A link written without one —
 * 'https://dev.amrnet.org/admin/set-password?token=...' — makes the browser ask
 * the server for that path, the server answers with the SPA's index.html, and
 * the router, finding no hash, matches the route for '/'. The curator lands on
 * the AMRnet home page with a working token in the address bar and no way to
 * tell the invitation from an expired one. That is exactly what happened to the
 * first five invitations.
 *
 * Recovering such a link needs no new token: inserting '/#' after the origin
 * turns it back into a working one.
 *
 * @param {string} baseUrl Origin of the site the invitation belongs to.
 * @param {string} token The invitation token.
 * @returns {string} The link to put in the invitation.
 */
export function invitationLink(baseUrl, token) {
  return `${String(baseUrl).replace(/\/+$/, '')}/#/admin/set-password?token=${encodeURIComponent(token)}`;
}

/**
 * The site an invitation belongs to, taken from the link itself.
 *
 * @param {string} link The invitation link.
 * @returns {string} Its origin, or the public site if the link cannot be read.
 */
function siteOf(link) {
  try {
    return new URL(String(link)).origin;
  } catch {
    return 'https://amrnet.org';
  }
}

/** @param {string} value Text to place in HTML. @returns {string} Escaped. */
function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

/**
 * Send one invitation through SES.
 *
 * The message goes to the CLI in a file, not on the command line, because a
 * command line is visible to every user on the machine through `ps` — and this
 * command line would contain the link, which is the credential. The file is
 * written to a private temporary directory and removed afterwards.
 *
 * @param {object} message As buildInvitationMessage returned it.
 * @param {string} region The AWS region SES is set up in.
 * @returns {Promise<string>} The SES message id.
 */
export async function sendInvitationEmail(message, region = process.env.AWS_REGION || 'us-east-1') {
  const dir = await mkdtemp(join(tmpdir(), 'amrnet-invite-'));
  const file = join(dir, 'message.json');
  try {
    await writeFile(file, JSON.stringify(message), { mode: 0o600 });
    const { stdout } = await run('aws', [
      'sesv2',
      'send-email',
      '--region',
      region,
      '--cli-input-json',
      `file://${file}`,
    ]);
    return JSON.parse(stdout).MessageId;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
