/**
 * Tests for the invitation message. Nothing is sent: buildInvitationMessage is
 * pure, and sendInvitationEmail is the only part that talks to SES.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildInvitationMessage } from './invitationEmail.js';

const convite = (overrides = {}) =>
  buildInvitationMessage({
    name: 'Natacha Couto',
    username: 'ncouto',
    scope: 'S. aureus, S. pneumoniae',
    link: 'https://dev.amrnet.org/admin/set-password?token=abc123',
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
    const texto = convite().Content.Simple.Body.Text.Data;
    assert.ok(texto.includes('ncouto'));
    assert.ok(texto.includes('S. aureus, S. pneumoniae'));
    assert.ok(texto.includes('Natacha Couto'));
  });

  it('says how long the link lasts, using the configured value', () => {
    assert.ok(convite().Content.Simple.Body.Text.Data.includes('72 hours'));
    assert.ok(convite({ expiresHours: 24 }).Content.Simple.Body.Text.Data.includes('24 hours'));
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
