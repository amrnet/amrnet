/**
 * Tests for reading a Pathogenwatch genome report into data.
 *
 * The shapes here are taken from a real K. pneumoniae report fetched on
 * 8 December 2026, cut down to what each test is about.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { definitionPairs, extractReport, tables, textOf } from './report.js';

/** An element node, as the report AST writes them. */
const el = (tagName, children, properties) => ({ type: 'element', tagName, properties, children });
/** A text node. */
const text = value => ({ type: 'text', value });
/** A `<dt>`/`<dd>` pair in the div the report wraps each one in. */
const pair = (key, value) => el('div', [el('dt', [text(key)]), el('dd', [text(value)])]);

describe('textOf', () => {
  it('joins the text under a node in order', () => {
    assert.equal(textOf(el('p', [text('ST'), el('span', [text('392')])])), 'ST392');
  });

  it('is empty for a node with no text, rather than throwing', () => {
    assert.equal(textOf(el('svg', [el('path', [], { d: 'M0 0' })])), '');
    assert.equal(textOf(null), '');
  });
});

describe('definitionPairs', () => {
  it('reads the pairs out of the divs the report nests them in', () => {
    const dl = el('dl', [pair('LIN code', '0_0_197_0'), pair('K locus', 'KL27')]);
    assert.deepEqual(definitionPairs(dl), { 'LIN code': '0_0_197_0', 'K locus': 'KL27' });
  });

  it('keeps a pair whose value is empty but drops a label with no value', () => {
    // An empty dd is a figure the report has and left blank; a dt with no dd
    // at all is a heading, and recording it as a blank would invent a field.
    const dl = el('dl', [pair('Confidence', ''), el('div', [el('dt', [text('Sublineage')])])]);
    assert.deepEqual(definitionPairs(dl), { Confidence: '' });
  });

  it('finds lists wherever they sit under the node', () => {
    const nested = el('section', [
      el('header', [el('h3', [text('Kaptive')])]),
      el('div', [el('dl', [pair('O locus', 'OL4')])]),
    ]);
    assert.deepEqual(definitionPairs(nested), { 'O locus': 'OL4' });
  });
});

describe('tables', () => {
  it('reads headers and rows as text', () => {
    const table = el('table', [
      el('thead', [el('tr', [el('th', [text('Drug/Class')]), el('th', [text('Resistance Determinants')])])]),
      el('tbody', [
        el('tr', [el('td', [text('Carbapenems')]), el('td', [text('KPC-2')])]),
        el('tr', [el('td', [text('Colistin')]), el('td', [])]),
      ]),
    ]);
    assert.deepEqual(tables(table), [
      {
        headers: ['Drug/Class', 'Resistance Determinants'],
        rows: [
          ['Carbapenems', 'KPC-2'],
          ['Colistin', ''],
        ],
      },
    ]);
  });
});

describe('extractReport', () => {
  const report = [
    el('section', [el('dl', [pair('Sequence type', '392'), pair('LIN code', '0_0_197_0_25_0_53_0_0_0')])], {
      dataLabel: 'Typing',
    }),
    el(
      'section',
      [
        el('table', [
          el('thead', [el('tr', [el('th', [text('Drug/Class')])])]),
          el('tbody', [el('tr', [el('td', [text('Carbapenems')])])]),
        ]),
      ],
      { dataLabel: 'AMR' },
    ),
    el('section', [el('svg', [el('path', [], { d: 'M0 0' })])], { dataLabel: 'Clustering' }),
  ];

  it('keeps the figures and drops the markup', () => {
    const out = extractReport(report);
    assert.deepEqual(out.Typing, { pairs: { 'Sequence type': '392', 'LIN code': '0_0_197_0_25_0_53_0_0_0' } });
    assert.deepEqual(out.AMR.tables, [{ headers: ['Drug/Class'], rows: [['Carbapenems']] }]);
  });

  it('leaves out a section that drew a picture and no figures', () => {
    // Clustering is a tree in the real report: an svg and nothing to read.
    assert.ok(!('Clustering' in extractReport(report)));
  });

  it('is a fraction of the size of what it read', () => {
    const before = JSON.stringify(report).length;
    const after = JSON.stringify(extractReport(report)).length;
    assert.ok(after < before / 2, `expected a large reduction, got ${after} from ${before}`);
  });

  it('gives an empty object for a report with nothing in it', () => {
    assert.deepEqual(extractReport(undefined), {});
    assert.deepEqual(extractReport([]), {});
  });
});
