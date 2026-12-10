/**
 * Tests for the invitation message. Nothing is sent: buildInvitationMessage is
 * pure, and sendInvitationEmail is the only part that talks to SES.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildInvitationMessage, invitationLink } from './invitationEmail.js';

const convite = (overrides = {}) =>
  buildInvitationMessage({
    name: 'Natacha Couto',
    username: 'ncouto',
    scope: 'S. aureus, S. pneumoniae',
    link: 'https://dev.amrnet.org/#/admin/set-password?token=abc123',
    to: 'someone@example.org',
    from: 'amrnetdashboard@gmail.com',
    expiresHours: 72,
    ...overrides,
  });

describe('buildInvitationMessage', () => {
  it('addresses the message to the curator and from the verified sender', () => {
    const m = convite();
    assert.deepEqual(m.Destination.ToAddresses, ['someone@example.org']);
    assert.equal(m.FromEmailAddress, 'amrnetdashboard@gmail.com');
    assert.equal(m.Content.Simple.Subject.Data, 'Your AMRnet curation account');
  });

  it('carries the link in both the text and the HTML part', () => {
    const m = convite();
    assert.ok(m.Content.Simple.Body.Text.Data.includes('token=abc123'));
    assert.ok(m.Content.Simple.Body.Html.Data.includes('token=abc123'));
  });

  it('tells the curator who they are and what they curate', () => {
    const m = convite();
    const texto = m.Content.Simple.Body.Text.Data;
    assert.ok(texto.includes('ncouto'));
    assert.ok(texto.includes('Natacha Couto'));
    // The label is Louise's wording, pinned here so it is not quietly reworded.
    assert.ok(texto.includes('You curate the DB: S. aureus, S. pneumoniae'));
    assert.ok(m.Content.Simple.Body.Html.Data.includes('You curate the DB:'));
  });

  it('says how long the link lasts, using the configured value', () => {
    assert.ok(convite().Content.Simple.Body.Text.Data.includes('72 hours'));
    assert.ok(convite({ expiresHours: 24 }).Content.Simple.Body.Text.Data.includes('24 hours'));
  });

  it('signs off with the AMRnet the invitation is for, not always the public site', () => {
    // An invitation to the dev dashboard that signed off with amrnet.org read
    // as though the link pointed at the wrong place, and production has no
    // admin area, so that signature was also a dead end.
    const dev = convite().Content.Simple.Body.Text.Data;
    assert.ok(dev.includes('AMRnet — https://dev.amrnet.org'));
    assert.ok(!dev.includes('AMRnet — https://amrnet.org'));

    const prod = convite({ link: 'https://amrnet.org/#/admin/set-password?token=t' }).Content.Simple.Body.Text.Data;
    assert.ok(prod.includes('AMRnet — https://amrnet.org'));
  });

  it('every link in the message points at the same host', () => {
    const m = convite();
    for (const parte of [m.Content.Simple.Body.Text.Data, m.Content.Simple.Body.Html.Data]) {
      const anfitrioes = new Set((parte.match(/https?:\/\/[^\s"<]+/g) || []).map(u => new URL(u).host));
      assert.deepEqual([...anfitrioes], ['dev.amrnet.org']);
    }
  });

  it('falls back to the public site when the link cannot be read as a URL', () => {
    const texto = convite({ link: 'nao-e-um-url' }).Content.Simple.Body.Text.Data;
    assert.ok(texto.includes('AMRnet — https://amrnet.org'));
  });

  it('escapes HTML in a name, so a quote or angle bracket cannot break the markup', () => {
    // Not expected in a curator's name, but the name comes from the command
    // line and ends up inside an HTML document.
    const m = convite({ name: 'A <script>alert(1)</script> B' });
    const html = m.Content.Simple.Body.Html.Data;
    assert.ok(!html.includes('<script>'), 'the tag must not survive into the HTML');
    assert.ok(html.includes('&lt;script&gt;'));
    // The plain-text part is not HTML and is left alone.
    assert.ok(m.Content.Simple.Body.Text.Data.includes('<script>'));
  });

  it('escapes the link too, so a token can never close the attribute', () => {
    const m = convite({ link: 'https://x/?token=a"onmouseover="evil()' });
    assert.ok(!m.Content.Simple.Body.Html.Data.includes('onmouseover="evil()'));
    assert.ok(m.Content.Simple.Body.Html.Data.includes('&quot;'));
  });
});

describe('invitationLink', () => {
  it('puts the route after the hash, because the client is a HashRouter', () => {
    const link = invitationLink('https://dev.amrnet.org', 'abc123');
    assert.equal(link, 'https://dev.amrnet.org/#/admin/set-password?token=abc123');
  });

  it('is a link the router can match, not one the server has to serve', () => {
    // The guard for the bug that sent five curators to the home page: without
    // the hash the path reaches the server, which answers with index.html, and
    // the router renders '/'.
    const link = invitationLink('https://dev.amrnet.org', 't');
    assert.ok(link.includes('/#/'), 'the link must carry the hash');
    assert.equal(new URL(link).pathname, '/', 'nothing but / may reach the server');
  });

  it('keeps the token readable to the page that consumes it', () => {
    const link = invitationLink('https://amrnet.org', 'a+b/c=');
    // useSearchParams parses the query inside the hash, so the token has to
    // survive as a query parameter rather than as part of the fragment's path.
    const query = new URLSearchParams(new URL(link).hash.split('?')[1]);
    assert.equal(query.get('token'), 'a+b/c=');
  });

  it('does not double the slash when the base URL ends in one', () => {
    assert.equal(
      invitationLink('https://amrnet.org/', 't'),
      'https://amrnet.org/#/admin/set-password?token=t',
    );
  });
});
