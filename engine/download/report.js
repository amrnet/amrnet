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
 * So the report is read rather than stored. Every top-level part of the page is
 * a `<section>` carrying a `dataLabel` — Accessions, Metadata, Typing, AMR,
 * Plasmid Inc Types, Virulence, Clustering, Core Stats, Assembly QC & Stats,
 * Organism — and inside each the figures live in definition lists and tables.
 * Taking those and dropping the markup keeps what the data is and loses only
 * how it was drawn, which is the difference between a kilobyte or two per
 * genome and seventy.
 *
 * Within a section the figures are grouped again, into nested `<section>`s
 * titled by an `<h3>`: Typing holds "MLST - Multilocus sequence typing",
 * "Core (cgMLST) lineage" and "Capsule (K) and O serotype predictions" for
 * K. pneumoniae, and four different ones for N. gonorrhoeae. That grouping is
 * data, not decoration, because the same key appears in more than one group:
 *
 *   - K. pneumoniae Typing has two `Confidence` keys, one for the K locus and
 *     one for the O locus.
 *   - N. gonorrhoeae Typing has two `Sequence type` keys, MLST and NG-STAR.
 *   - S. Typhi Typing has two `Serotype` keys, SISTR and SeqSero2.
 *   - S. Typhi AMR has two identically headed tables, PAARSNP and
 *     ResfinderPlus.
 *
 * Flatten a section and one of each pair is lost, silently, with the survivor
 * looking like a perfectly good answer. So subsections are kept, each with its
 * title and its pairs in document order, and the flat view is offered as an
 * accessor for the callers that genuinely do not care.
 *
 * This deliberately does no organism-specific interpretation: it does not know
 * what a Kleborate column means or which subsection the genotype comes from.
 * That lives in ./analyses.js, which reads what this hands back.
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
 * A definition-list key, as the report writes it.
 *
 * The page's own header draws `Project:` with the colon inside the `<dt>`,
 * while the labelled sections leave it to CSS. Dropping it either way means a
 * caller asks for `Project`, not for whichever of the two it happens to be.
 *
 * @param {object} node A `<dt>` node.
 * @returns {string} The key.
 */
function keyOf(node) {
  return textOf(node).trim().replace(/:$/, '');
}

/**
 * The `<dt>`/`<dd>` pairs of one definition list, in document order.
 *
 * The report nests each pair in a `div.dl-item` inside the `<dl>`, but plain
 * `<dt><dd>` siblings are read too, so a change of wrapper does not empty the
 * section out.
 *
 * @param {object} node A `<dl>` node.
 * @returns {Array<[string, string]>} Key/value pairs, keys possibly repeated.
 */
function listPairs(node) {
  const pairs = [];
  let pending = null;

  const take = children => {
    for (const child of children ?? []) {
      if (!child || typeof child !== 'object') continue;
      if (child.tagName === 'dt') {
        pending = keyOf(child);
      } else if (child.tagName === 'dd') {
        // A dd with no dt before it is a value with nothing to call it.
        if (pending) pairs.push([pending, textOf(child).trim()]);
        pending = null;
      } else {
        take(child.children);
      }
    }
  };
  take(node.children);
  return pairs;
}

/**
 * The `<dt>`/`<dd>` pairs of every definition list under a node, in order.
 *
 * @param {object|Array|null} node Where to look.
 * @param {Array} [into] Accumulator.
 * @returns {Array<[string, string]>} Key/value pairs, keys possibly repeated.
 */
export function definitionPairs(node, into = []) {
  if (Array.isArray(node)) {
    for (const item of node) definitionPairs(item, into);
    return into;
  }
  if (!node || typeof node !== 'object') return into;

  if (node.tagName === 'dl') {
    into.push(...listPairs(node));
    return into;
  }

  for (const child of node.children ?? []) definitionPairs(child, into);
  return into;
}

/**
 * One table as headers and rows of text.
 *
 * @param {object} node A `<table>` node.
 * @returns {{headers: string[], rows: string[][]}} The table.
 */
function readTable(node) {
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
  return { headers, rows };
}

/**
 * Every table under a node, as headers and rows of text.
 *
 * @param {object|Array|null} node Where to look.
 * @param {Array} [into] Accumulator.
 * @returns {Array<{headers: string[], rows: string[][]}>} The tables, in order.
 */
export function tables(node, into = []) {
  if (Array.isArray(node)) {
    for (const item of node) tables(item, into);
    return into;
  }
  if (!node || typeof node !== 'object') return into;

  if (node.tagName === 'table') {
    into.push(readTable(node));
    return into;
  }

  for (const child of node.children ?? []) tables(child, into);
  return into;
}

/**
 * What a nested section's `<header>` says: its `<h3>` title, and whatever else
 * the header carries.
 *
 * The rest is not decoration either. The AMR subsections link the library they
 * were called against — `PAARSNP AMR - Library 1280 version 0.0.16`, pointing
 * at `amr-libraries/blob/0.0.16/1280.toml` — and that version is the one thing
 * that says which calls a resistance phenotype came from. pf-webspyder's
 * parser leaves its `Library Version` column empty for want of it.
 *
 * @param {object} node A `<section>` node.
 * @returns {{title: string, note: string}|null} The title and the rest, or
 *   null where the section has no `<h3>` and so is not a titled subsection.
 */
function subsectionHeader(node) {
  for (const child of node.children ?? []) {
    if (child?.tagName !== 'header') continue;
    let title = null;
    const rest = [];
    for (const part of child.children ?? []) {
      if (part?.tagName === 'h3') title ??= textOf(part).trim();
      else rest.push(textOf(part).trim());
    }
    if (title !== null) return { title, note: rest.filter(Boolean).join(' ') };
  }
  return null;
}

/**
 * The pairs, tables and titled subsections under a node.
 *
 * A titled subsection is taken whole and not descended into again, so each
 * figure belongs to exactly one place and nothing is counted twice.
 *
 * @param {object|Array|null} node Where to look.
 * @param {object} [into] Accumulator.
 * @returns {{pairs: Array, tables: Array, subsections: Array}} What was found.
 */
function collect(node, into = { pairs: [], tables: [], subsections: [] }) {
  if (Array.isArray(node)) {
    for (const item of node) collect(item, into);
    return into;
  }
  if (!node || typeof node !== 'object') return into;

  if (node.tagName === 'section') {
    const header = subsectionHeader(node);
    if (header) {
      const inner = collect(node.children ?? [], { pairs: [], tables: [], subsections: [] });
      into.subsections.push(prune({ ...header, ...inner }));
      return into;
    }
  }
  if (node.tagName === 'dl') {
    into.pairs.push(...listPairs(node));
    return into;
  }
  if (node.tagName === 'table') {
    into.tables.push(readTable(node));
    return into;
  }

  for (const child of node.children ?? []) collect(child, into);
  return into;
}

/**
 * Drop the empty parts of a section or subsection.
 *
 * @param {object} part A collected section.
 * @returns {object} The same without its empty keys.
 */
function prune(part) {
  const out = {};
  if (part.title !== undefined) out.title = part.title;
  if (part.note) out.note = part.note;
  if (part.pairs?.length) out.pairs = part.pairs;
  if (part.tables?.length) out.tables = part.tables;
  if (part.subsections?.length) out.subsections = part.subsections;
  return out;
}

/**
 * Read a report's sections into data.
 *
 * @param {object|Array|null} ast The `reportAST` from the report endpoint.
 * @returns {object} Section label to `{pairs, tables, subsections}`, each key
 *   present only where it holds something, and empty sections omitted.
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
      const found = prune(collect(node));
      // A section that drew an icon and nothing else is not worth a key.
      if (Object.keys(found).length) sections[label] = found;
      // Labelled sections do not nest, so there is nothing further to find.
      return;
    }

    for (const child of node.children ?? []) visit(child);
  };
  visit(ast);
  return sections;
}

/**
 * One section of an extracted report, by label.
 *
 * Pathogenwatch has reworded labels before — pf-webspyder's parser still asks
 * for `QC & Stats`, which the live reports now call `Assembly QC & Stats`, and
 * gets nothing back for it. So an exact label wins, and a label that is
 * contained in one of the report's own is accepted after that.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @returns {object|null} The section, or null where the report has no such one.
 */
export function section(report, label) {
  if (!report || typeof report !== 'object') return null;
  if (report[label]) return report[label];
  const wanted = label.toLowerCase();
  for (const [key, value] of Object.entries(report)) {
    if (key.toLowerCase().includes(wanted)) return value;
  }
  return null;
}

/**
 * Every `<dt>`/`<dd>` pair of a section and its subsections, in order.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @returns {Array<[string, string]>} Key/value pairs, keys possibly repeated.
 */
export function sectionOrderedPairs(report, label) {
  const found = section(report, label);
  if (!found) return [];
  const pairs = [...(found.pairs ?? [])];
  const descend = parts => {
    for (const part of parts ?? []) {
      pairs.push(...(part.pairs ?? []));
      descend(part.subsections);
    }
  };
  descend(found.subsections);
  return pairs;
}

/**
 * A section's pairs flattened to a plain object, the last of a repeated key
 * winning — the same reading pf-webspyder's `section_dl_pairs` gives.
 *
 * Only use this where the section is known not to repeat a key, or where which
 * of the repeats you get genuinely does not matter. Where it does, ask for the
 * subsection by name.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @returns {object} Key to value.
 */
export function sectionPairs(report, label) {
  return Object.fromEntries(sectionOrderedPairs(report, label));
}

/**
 * Every table of a section and its subsections, in document order.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @returns {Array<{headers: string[], rows: string[][]}>} The tables.
 */
export function sectionTables(report, label) {
  const found = section(report, label);
  if (!found) return [];
  const all = [...(found.tables ?? [])];
  const descend = parts => {
    for (const part of parts ?? []) {
      all.push(...(part.tables ?? []));
      descend(part.subsections);
    }
  };
  descend(found.subsections);
  return all;
}

/**
 * One subsection of a section, by a fragment of its title.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @param {string} title A fragment of the subsection's `<h3>`, case ignored.
 * @returns {object|null} The subsection, or null where there is no such one.
 */
export function subsection(report, label, title) {
  const found = section(report, label);
  if (!found) return null;
  const wanted = title.toLowerCase();
  const search = parts => {
    for (const part of parts ?? []) {
      if ((part.title ?? '').toLowerCase().includes(wanted)) return part;
      const deeper = search(part.subsections);
      if (deeper) return deeper;
    }
    return null;
  };
  return search(found.subsections);
}

/**
 * One subsection's pairs, in document order, with repeated keys kept.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @param {string} title A fragment of the subsection's `<h3>`, case ignored.
 * @returns {Array<[string, string]>} Key/value pairs.
 */
export function subsectionPairs(report, label, title) {
  return subsection(report, label, title)?.pairs ?? [];
}

/**
 * One subsection's tables, in document order.
 *
 * @param {object|null} report An extracted report.
 * @param {string} label The section label.
 * @param {string} title A fragment of the subsection's `<h3>`, case ignored.
 * @returns {Array<{headers: string[], rows: string[][]}>} The tables.
 */
export function subsectionTables(report, label, title) {
  return subsection(report, label, title)?.tables ?? [];
}
