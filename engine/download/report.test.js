/**
 * Tests for reading a Pathogenwatch genome report into data.
 *
 * The shapes here are taken from real K. pneumoniae, N. gonorrhoeae and
 * S. Typhi reports fetched on 8 December 2026, cut down to what each test is
 * about. The repeated keys are not contrived: every one of them is in a live
 * report, and each would be lost by a flat reading.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  definitionPairs,
  extractReport,
  section,
  sectionOrderedPairs,
  sectionPairs,
  sectionTables,
  subsection,
  subsectionPairs,
  subsectionTables,
  tables,
  textOf,
} from './report.js';

/** An element node, as the report AST writes them. */
const el = (tagName, children, properties) => ({ type: 'element', tagName, properties, children });
/** A text node. */
const text = value => ({ type: 'text', value });
/** A `<dt>`/`<dd>` pair in the div the report wraps each one in. */
const pair = (key, value) => el('div', [el('dt', [text(key)]), el('dd', [text(value)])]);
/** A titled subsection, as the report nests them inside a labelled section. */
const group = (title, children, link) =>
  el('section', [el('header', [el('h3', [text(title)]), ...(link ? [el('a', [text(link)])] : [])]), ...children]);
/** A table with one header row and any number of body rows. */
const table = (headers, rows) =>
  el('table', [
    el('thead', [
      el(
        'tr',
        headers.map(header => el('th', [text(header)])),
      ),
    ]),
    el(
      'tbody',
      rows.map(cells =>
        el(
          'tr',
          cells.map(cell => el('td', [text(cell)])),
        ),
      ),
    ),
  ]);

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
    assert.deepEqual(definitionPairs(dl), [
      ['LIN code', '0_0_197_0'],
      ['K locus', 'KL27'],
    ]);
  });

  it('keeps both of a repeated key, in the order the report lists them', () => {
    // Kaptive writes the K locus confidence and then the O locus confidence,
    // and calls them both Confidence. A dictionary keeps one.
    const dl = el('dl', [
      pair('K locus', 'KL27'),
      pair('Confidence', 'Typeable'),
      pair('O locus', 'OL4'),
      pair('Confidence', 'Untypeable'),
    ]);
    assert.deepEqual(definitionPairs(dl), [
      ['K locus', 'KL27'],
      ['Confidence', 'Typeable'],
      ['O locus', 'OL4'],
      ['Confidence', 'Untypeable'],
    ]);
  });

  it('keeps a pair whose value is empty but drops a label with no value', () => {
    // An empty dd is a figure the report has and left blank; a dt with no dd
    // at all is a heading, and recording it as a blank would invent a field.
    const dl = el('dl', [pair('Confidence', ''), el('div', [el('dt', [text('Sublineage')])])]);
    assert.deepEqual(definitionPairs(dl), [['Confidence', '']]);
  });

  it('drops the colon the page header writes inside the dt', () => {
    assert.deepEqual(definitionPairs(el('dl', [pair('Project:', 'Always-on')])), [['Project', 'Always-on']]);
  });

  it('reads plain dt and dd siblings as well as the wrapped ones', () => {
    const dl = el('dl', [el('dt', [text('Serotype')]), el('dd', [text('Typhi')])]);
    assert.deepEqual(definitionPairs(dl), [['Serotype', 'Typhi']]);
  });

  it('finds lists wherever they sit under the node', () => {
    const nested = el('section', [
      el('header', [el('h3', [text('Kaptive')])]),
      el('div', [el('dl', [pair('O locus', 'OL4')])]),
    ]);
    assert.deepEqual(definitionPairs(nested), [['O locus', 'OL4']]);
  });
});

describe('tables', () => {
  it('reads headers and rows as text', () => {
    const node = table(
      ['Drug/Class', 'Resistance Determinants'],
      [
        ['Carbapenems', 'KPC-2'],
        ['Colistin', ''],
      ],
    );
    assert.deepEqual(tables(node), [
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
    el(
      'section',
      [
        el('header', [el('h2', [text('Typing')])]),
        group('MLST - Multilocus sequence typing', [
          el('dl', [pair('Sequence type', '7827')]),
          table(['abcZ', 'adk'], [['59', '39']]),
        ]),
        group('NG-STAR – Sequence typing for antimicrobial resistance', [
          el('dl', [pair('Sequence type', '38')]),
          table(['penA', 'mtrR'], [['13.001', '19']]),
        ]),
      ],
      { dataLabel: 'Typing' },
    ),
    el(
      'section',
      [
        group(
          'PAARSNP AMR',
          [table(['Agent', 'Inferred resistance'], [['Penicillin', 'Resistant']])],
          'PAARSNP AMR - Library 485 version 0.0.17',
        ),
      ],
      { dataLabel: 'AMR' },
    ),
    el('section', [el('dl', [pair('QC', 'Passed'), pair('N50', '46,865')])], { dataLabel: 'Assembly QC & Stats' }),
    el('section', [el('svg', [el('path', [], { d: 'M0 0' })])], { dataLabel: 'Clustering' }),
  ];
  const out = extractReport(report);

  it('keeps the figures and drops the markup', () => {
    assert.deepEqual(out['Assembly QC & Stats'], {
      pairs: [
        ['QC', 'Passed'],
        ['N50', '46,865'],
      ],
    });
  });

  it('keeps each subsection apart, so a repeated key is not lost', () => {
    // Both of N. gonorrhoeae's Typing subsections call their figure Sequence
    // type: one is the MLST ST, the other the NG-STAR ST. They are different
    // numbers for different schemes, and a flat section has room for one.
    assert.deepEqual(
      out.Typing.subsections.map(part => [part.title, part.pairs]),
      [
        ['MLST - Multilocus sequence typing', [['Sequence type', '7827']]],
        ['NG-STAR – Sequence typing for antimicrobial resistance', [['Sequence type', '38']]],
      ],
    );
    assert.deepEqual(subsectionPairs(out, 'Typing', 'NG-STAR'), [['Sequence type', '38']]);
  });

  it('keeps the library a subsection links, because nothing else states it', () => {
    assert.equal(subsection(out, 'AMR', 'PAARSNP').note, 'PAARSNP AMR - Library 485 version 0.0.17');
  });

  it('leaves out a section that drew a picture and no figures', () => {
    assert.ok(!('Clustering' in out));
  });

  it('is a fraction of the size of what it read', () => {
    const before = JSON.stringify(report).length;
    const after = JSON.stringify(out).length;
    assert.ok(after < before / 2, `expected a large reduction, got ${after} from ${before}`);
  });

  it('gives an empty object for a report with nothing in it', () => {
    assert.deepEqual(extractReport(undefined), {});
    assert.deepEqual(extractReport([]), {});
  });

  describe('reading it back', () => {
    it('finds a section whose label the report has reworded', () => {
      // pf-webspyder asks for 'QC & Stats'; the live reports say
      // 'Assembly QC & Stats' and the Python has been reading nothing since.
      assert.equal(sectionPairs(out, 'QC & Stats').QC, 'Passed');
      assert.equal(section(out, 'Assembly QC & Stats'), section(out, 'QC & Stats'));
    });

    it('is null, not a throw, for a section the report does not have', () => {
      assert.equal(section(out, 'Virulence'), null);
      assert.deepEqual(sectionPairs(out, 'Virulence'), {});
      assert.deepEqual(sectionTables(out, 'Virulence'), []);
      assert.deepEqual(subsectionPairs(out, 'Typing', 'Kaptive'), []);
      assert.deepEqual(subsectionTables(out, 'AMR', 'ResfinderPlus'), []);
    });

    it('gathers a section and its subsections, subsections last', () => {
      assert.deepEqual(sectionOrderedPairs(out, 'Typing'), [
        ['Sequence type', '7827'],
        ['Sequence type', '38'],
      ]);
      assert.deepEqual(
        sectionTables(out, 'Typing').map(found => found.headers),
        [
          ['abcZ', 'adk'],
          ['penA', 'mtrR'],
        ],
      );
    });

    it('lets the last of a repeated key win when flattened, and says so', () => {
      // The flat reading is the one pf-webspyder takes. It is offered, but a
      // caller that cares which it gets asks for the subsection instead.
      assert.deepEqual(sectionPairs(out, 'Typing'), { 'Sequence type': '38' });
    });
  });
});
