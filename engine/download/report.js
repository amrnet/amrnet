/**
 * Read a Pathogenwatch genome report into data.
 *
 * `GET /api/genomes/report` answers with `reportAST`: the report page rendered
 * as a tree of `{ type: 'element', tagName, properties, children }`. It looks
 * like presentation, and it was treated as such here until 8 December 2026,
 * when it turned out to be the only working source for most of what the
 * dashboard shows. The details endpoint returns typing summaries — an MLST
 * number, a cgMLST hash, a QC flag — and none of the Kleborate columns, the
 * LIN code, the Kaptive loci or the per-class resistance calls. The bulk CSV
 * endpoint that would serve those properly does not work: its pre-generated
 * objects come back empty, and `/api/collections/genomes` answers 400, which
 * pf-webspyder's own investigation reached before this one did.
 *
 * So the report is read rather than stored. Every section of the page is a
 * `<section>` carrying a `dataLabel` — Accessions, Metadata, Typing, AMR,
 * Plasmid Inc Types, Virulence, Clustering, Core Stats, Assembly QC & Stats,
 * Organism — and inside each the figures live in definition lists and tables.
 * Taking those and dropping the markup keeps what the data is and loses only
 * how it was drawn, which is the difference between a kilobyte or two per
 * genome and seventy.
 *
 * This deliberately does no organism-specific interpretation: it does not know
 * what a Kleborate column means or which section the genotype comes from. It
 * hands back the sections as they are so the harmonisation stage can map them,
 * and so a change in how Pathogenwatch words a heading shows up there, where
 * the mapping lives, rather than here.
 */

/**
 * All the text under a node, in order.
 *
 * @param {object|Array|null} node An AST node, or a list of them.
 * @returns {string} The text.
 */
export function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return node.value ?? '';
  return textOf(node.children ?? []);
}

/**
 * The `<dt>`/`<dd>` pairs of every definition list under a node.
 *
 * The report nests each pair in a div inside the `<dl>`, so this walks rather
 * than reading `dl` children in twos.
 *
 * @param {object|Array|null} node Where to look.
 * @param {object} [into] Accumulator.
 * @returns {object} Key to value.
 */
export function definitionPairs(node, into = {}) {
  if (Array.isArray(node)) {
    for (const item of node) definitionPairs(item, into);
    return into;
  }
  if (!node || typeof node !== 'object') return into;

  if (node.tagName === 'dl') {
    for (const group of node.children ?? []) {
      let key = null;
      let value = null;
      for (const item of group?.children ?? []) {
        if (item?.tagName === 'dt') key = textOf(item).trim();
        else if (item?.tagName === 'dd') value = textOf(item).trim();
      }
      // A key with no dd is a label with nothing filled in, not a pair.
      if (key && value !== null) into[key] = value;
    }
  }

  for (const child of node.children ?? []) definitionPairs(child, into);
  return into;
}

/**
 * Every table under a node, as headers and rows of text.
 *
 * @param {object|Array|null} node Where to look.
 * @param {Array} [into] Accumulator.
 * @returns {Array<{headers: string[], rows: string[][]}>} The tables.
 */
export function tables(node, into = []) {
  if (Array.isArray(node)) {
    for (const item of node) tables(item, into);
    return into;
  }
  if (!node || typeof node !== 'object') return into;

  if (node.tagName === 'table') {
    const headers = [];
    const rows = [];
    for (const part of node.children ?? []) {
      if (part?.tagName === 'thead') {
        for (const tr of part.children ?? []) {
          if (tr?.tagName === 'tr') headers.push(...(tr.children ?? []).map(cell => textOf(cell).trim()));
        }
      } else if (part?.tagName === 'tbody') {
        for (const tr of part.children ?? []) {
          if (tr?.tagName === 'tr') rows.push((tr.children ?? []).map(cell => textOf(cell).trim()));
        }
      }
    }
    into.push({ headers, rows });
  }

  for (const child of node.children ?? []) tables(child, into);
  return into;
}

/**
 * Read a report's sections into data.
 *
 * @param {object|Array|null} ast The `reportAST` from the report endpoint.
 * @returns {object} Section label to `{pairs, tables}`, empty sections omitted.
 */
export function extractReport(ast) {
  const sections = {};
  const visit = node => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (!node || typeof node !== 'object') return;

    const label = node.properties?.dataLabel;
    if (typeof label === 'string' && label !== '') {
      const pairs = definitionPairs(node);
      const found = tables(node);
      // A section that drew an icon and nothing else is not worth a key.
      if (Object.keys(pairs).length || found.length) {
        sections[label] = { pairs, ...(found.length ? { tables: found } : {}) };
      }
      // Sections do not nest, so there is nothing further down to find.
      return;
    }

    for (const child of node.children ?? []) visit(child);
  };
  visit(ast);
  return sections;
}
