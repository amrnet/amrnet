/**
 * Read a Pathogenwatch genome report into the analysis rows AMRnet publishes.
 *
 * This is a port of pf-webspyder's `report_parser.py`, which worked out where
 * in a genome report each figure lives — and that is the only place several of
 * them live at all. `/api/genomes/details` gives an MLST number, a cgMLST
 * hash and a QC flag; the bulk CSV endpoint that would give the rest answers
 * with empty objects. So the report page is the source, and this module is the
 * knowledge of how to read it.
 *
 * ./report.js turns the report's markup into sections; this turns sections
 * into the columns Pathogenwatch's own CSV downloads carry, because those are
 * the names the published collections were built from — `amrnetdb_kpneumo`
 * holds `AGly_acquired`, `Bla_chr`, `YbST`, `K_locus` and the rest of
 * Kleborate's header verbatim. Publishing renames the handful that differ
 * (`clonal_complex` to `Clonal Group`, `resistance_class_count` to
 * `num_resistance_classes`); that mapping belongs to the harmonise stage, not
 * here.
 *
 * Where this departs from the Python, it is because a live report proved the
 * Python wrong, and each departure is marked at the point it happens:
 *
 *   1. The QC section is called `Assembly QC & Stats`. The Python asks for
 *      `QC & Stats`, matches nothing, and silently reports no assembly stats
 *      at all.
 *   2. Four Kleborate resistance columns that the published data holds are
 *      missing from the Python's class map, so it drops the inhibitor-
 *      combination β-lactamases on the floor.
 *   3. The report lists point mutations in the same cell as acquired genes.
 *      The Python copies the cell whole, which puts `GyrA:p.Ser83Ile` into
 *      `Flq_acquired` — a gene column holding a mutation. They are separated
 *      here, by the grammar the mutations are written in.
 *   4. `Bla_chr` is the chromosomal β-lactamase, which in K. pneumoniae means
 *      SHV. The Python puts the whole Penicillins cell there and leaves
 *      `Bla_acquired` empty, so a genome with OXA-1 publishes as having none.
 *   5. The Kleborate scores are derivable and the Python leaves them at their
 *      defaults.
 *
 * Each of those was checked against the published collection before being
 * changed: 48,138 K. pneumoniae documents agree with the score definitions
 * used here, and `Bla_chr` is SHV in every one of them.
 */

import { section, sectionPairs, sectionTables, subsection, subsectionPairs, subsectionTables } from './report.js';

/**
 * A number as the report writes it, as a number would be written.
 *
 * @param {string|number|null|undefined} value The cell.
 * @returns {string|number} Without thousands separators or a trailing percent.
 */
function cleanNumber(value) {
  if (typeof value !== 'string') return value ?? '';
  return value.replace(/,/g, '').replace(/%$/, '');
}

/**
 * The first of several values that is neither empty nor absent.
 *
 * @param {...*} values The candidates, best first.
 * @returns {*} The first that holds something, or ''.
 */
function first(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return '';
}

/**
 * A subsection's pairs as an object, falling back to the whole section.
 *
 * A reworded `<h3>` should cost the figures that only that subsection holds,
 * not every figure in the section, so the flat reading stands in for it.
 *
 * @param {object} report An extracted report.
 * @param {string} label The section label.
 * @param {string} title A fragment of the subsection's title.
 * @returns {object} Key to value.
 */
function groupPairs(report, label, title) {
  const pairs = subsectionPairs(report, label, title);
  if (pairs.length) return Object.fromEntries(pairs);
  return sectionPairs(report, label);
}

/**
 * A subsection's first table, falling back to the section's first.
 *
 * @param {object} report An extracted report.
 * @param {string} label The section label.
 * @param {string} title A fragment of the subsection's title.
 * @returns {{headers: string[], rows: string[][]}|null} The table.
 */
function groupTable(report, label, title) {
  const own = subsectionTables(report, label, title);
  if (own.length) return own[0];
  return sectionTables(report, label)[0] ?? null;
}

/**
 * A table's first row read against its headers.
 *
 * @param {{headers: string[], rows: string[][]}|null} table The table.
 * @returns {object} Header to cell, empty where the table has no rows.
 */
function headedRow(table) {
  const row = {};
  const cells = table?.rows?.[0];
  if (!cells) return row;
  table.headers.forEach((header, index) => {
    if (header) row[header] = cells[index] ?? '';
  });
  return row;
}

/**
 * The identifying columns every analysis row starts with.
 *
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The two columns.
 */
function identity({ uuid, name }) {
  return { 'Genome ID': uuid ?? '', 'Genome Name': name ?? '' };
}

/**
 * The version a subsection's header links to, where it links to one.
 *
 * Pathogenwatch writes it as prose — `PAARSNP AMR - Library 1280 version
 * 0.0.16` — so the number is taken out of the sentence.
 *
 * @param {object|null} part A subsection.
 * @returns {string} The version, or ''.
 */
function versionOf(part) {
  return /version\s+(\S+)/i.exec(part?.note ?? '')?.[1] ?? '';
}

// ---------------------------------------------------------------------------
// Analyses every organism has
// ---------------------------------------------------------------------------

/**
 * MLST: the sequence type and its seven alleles.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The mlst.csv columns.
 */
export function parseMlst(report, details, genome) {
  const group = subsection(report, 'Typing', 'MLST');
  const row = {
    ...identity(genome),
    // pf-webspyder reads this from a text node beginning `mlst-`. Current
    // reports carry no such node, and no library link either, so this is
    // empty until Pathogenwatch starts stating it again.
    Version: versionOf(group),
    ST: first(details?.mlst, groupPairs(report, 'Typing', 'MLST')['Sequence type']),
  };
  return { ...row, ...headedRow(group?.tables?.[0] ?? groupTable(report, 'Typing', 'MLST')) };
}

/**
 * Assembly metrics: what QUAST measured.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The metrics.csv columns.
 */
export function parseMetrics(report, details, genome) {
  // Departure 1: the section is `Assembly QC & Stats`. Asking for the
  // Python's `QC & Stats` finds it because a contained label is accepted.
  const pairs = sectionPairs(report, 'QC & Stats');
  return {
    ...identity(genome),
    QC: first(pairs.QC, details?.qc ? 'Passed' : 'Failed'),
    'Genome Length': cleanNumber(first(pairs['Genome length'], details?.length)),
    'No. Contigs': cleanNumber(first(pairs['No. contigs'], details?.contigs)),
    'Largest contig': cleanNumber(pairs['Largest contig']),
    'GC Content': cleanNumber(first(pairs['GC content'], details?.gcContent)),
    N50: cleanNumber(first(pairs.N50, details?.n50)),
    'Ns per 100 kbp': first(pairs["N's per 100 kbp"]),
    'Average Contig Length': cleanNumber(pairs['Average contig length']),
  };
}

/**
 * Speciator: which species the assembly was called as.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The speciator.csv columns.
 */
export function parseSpeciator(report, details, genome) {
  const pairs = sectionPairs(report, 'Organism');
  const species = first(details?.species, pairs['Species name']);
  return {
    ...identity(genome),
    Version: '',
    'Organism Name': '',
    'Organism ID': '',
    'Species Name': species,
    'Species ID': first(pairs['Taxonomy ID'], details?.organismId),
    'Genus Name': typeof species === 'string' ? species.split(' ')[0] : '',
    'Genus ID': '',
    'Reference Library': '',
    'Reference ID': first(pairs.Reference),
    'Matching Hashes': first(pairs['Matching hashes']),
    'p-Value': first(pairs['p-value']),
    'Mash Distance': first(pairs['Mash distance']),
  };
}

/**
 * Core stats: how much of the reference core the assembly matched.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The core.csv columns.
 */
export function parseCore(report, details, genome) {
  const pairs = sectionPairs(report, 'Core Stats');
  return {
    ...identity(genome),
    Version: '',
    'Species Identifier': first(details?.organismId),
    'No. Matched Families': cleanNumber(pairs['Families matched']),
    'No. Complete Alleles': cleanNumber(pairs['Complete alleles']),
    'Kernel Size (nts)': cleanNumber(pairs['Core matches']),
    '% Kernel Matched': cleanNumber(pairs['Core families']),
    'Pathogenwatch Reference': first(pairs['Pathogenwatch reference'], details?.corefp),
  };
}

// ---------------------------------------------------------------------------
// Klebsiella
// ---------------------------------------------------------------------------

/** `98.5554% (614/623)`, as the cgMLST sections write an identity. */
const IDENTITY = /([\d.]+)%\s*\((\d+)\/(\d+)\)/;

/**
 * The LIN code as the published data writes it: commas, not underscores.
 *
 * @param {string|undefined} value The report's LIN code.
 * @returns {string} With separators swapped.
 */
function linCode(value) {
  return (value ?? '').replace(/_/g, ',');
}

/**
 * Klebsiella LIN codes: the Pasteur cgMLST lineage call.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The klebsiella-lincodes.csv columns.
 */
export function parseKlebsiellaLincodes(report, details, genome) {
  const pairs = groupPairs(report, 'Typing', 'cgMLST');
  const identityMatch = IDENTITY.exec(pairs.Identity ?? '');
  return {
    ...identity(genome),
    // The published `cgST` is the details hash, not the report's number: the
    // dashboard joins on it, so it is kept as the dashboard has it.
    cgST: first(details?.cgmlstSt),
    'Closest cgST': first(pairs['Closest reference cgST(s)'], pairs['Closest cgST']),
    'LIN code': linCode(pairs['LIN code']),
    Sublineage: first(pairs.Sublineage),
    'Clonal Group': first(pairs['Clonal group']),
    Identity: identityMatch?.[1] ?? '',
    Identical: identityMatch?.[2] ?? '',
    'Compared Loci Count': identityMatch?.[3] ?? '',
    'Closest profile(s)': '',
  };
}

/**
 * cgMLST: the same lineage call, in the columns cgmlst.csv uses.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The cgmlst.csv columns.
 */
export function parseCgmlst(report, details, genome) {
  const pairs = groupPairs(report, 'Typing', 'cgMLST');
  const identityMatch = IDENTITY.exec(pairs.Identity ?? '');
  return {
    ...identity(genome),
    Sublineage: first(pairs.Sublineage),
    'Clonal Group': first(pairs['Clonal group']),
    'LIN code': linCode(pairs['LIN code']),
    'Core Genome ST': first(pairs['Core genome sequence type'], details?.cgmlstSt),
    'Closest cgST': first(pairs['Closest reference cgST(s)'], pairs['Closest cgST']),
    'Identity %': identityMatch?.[1] ?? '',
    'Identical Loci': identityMatch?.[2] ?? '',
    'Compared Loci': identityMatch?.[3] ?? '',
  };
}

/**
 * Kaptive: the capsule and O-antigen locus calls.
 *
 * The subsection lists the K locus and then the O locus, and calls both
 * confidences `Confidence`. Flatten it and one of them wins at random, so the
 * pairs are walked in order and the second `Confidence` is the O locus's.
 *
 * pf-webspyder reads `OC locus` and reports `OC Confidence`; the live reports
 * write `O locus` and `Predicted O type`, which is also what the published
 * collection calls them, so both wordings are read and the published ones are
 * what comes out.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The kaptive.csv columns.
 */
export function parseKaptive(report, details, genome) {
  const pairs = subsectionPairs(report, 'Typing', 'Capsule');
  const row = {
    ...identity(genome),
    'K locus': '',
    'Predicted capsule type': '',
    'K Confidence': '',
    'O locus': '',
    'Predicted O type': '',
    'O Confidence': '',
  };

  let seenO = false;
  for (const [key, value] of pairs) {
    if (key === 'K locus') row['K locus'] = value;
    else if (key === 'Predicted capsule type') row['Predicted capsule type'] = value;
    else if (key === 'O locus' || key === 'OC locus') {
      row['O locus'] = value;
      seenO = true;
    } else if (key === 'Predicted O type' || key === 'Predicted OC type') row['Predicted O type'] = value;
    else if (key === 'Confidence') {
      if (seenO) row['O Confidence'] = value;
      else row['K Confidence'] = value;
    }
  }

  row['K locus'] = first(row['K locus'], details?.kaptiveK);
  row['O locus'] = first(row['O locus'], details?.kaptiveO);
  return row;
}

// ---------------------------------------------------------------------------
// Kleborate
// ---------------------------------------------------------------------------

/**
 * A drug class in the Kleborate AMR table, to the acquired-gene column it
 * fills.
 *
 * Departure 2: the two inhibitor-combination classes are in the published
 * collection and absent from pf-webspyder's map, which drops them.
 */
const ACQUIRED_BY_CLASS = {
  Aminoglycosides: 'AGly_acquired',
  Carbapenems: 'Bla_Carb_acquired',
  'Cephalosporins (3rd gen.)': 'Bla_ESBL_acquired',
  'Cephalosporins (3rd gen.) + β-lactamase inhibitors': 'Bla_ESBL_inhR_acquired',
  'Penicillins + β-lactamase inhibitors': 'Bla_inhR_acquired',
  Colistin: 'Col_acquired',
  Fluoroquinolones: 'Flq_acquired',
  Fosfomycin: 'Fcyn_acquired',
  Glycopeptides: 'Gly_acquired',
  Macrolides: 'MLS_acquired',
  Phenicols: 'Phe_acquired',
  Rifampin: 'Rif_acquired',
  Sulfonamides: 'Sul_acquired',
  Tetracycline: 'Tet_acquired',
  Tigecycline: 'Tgc_acquired',
  Trimethoprim: 'Tmt_acquired',
};

/**
 * A mutated gene, to the mutation column Kleborate records it in.
 *
 * The report writes mutations in the same cell as the acquired genes of the
 * class they confer resistance to — `norA, qnrB1, GyrA:p.Ser83Ile` under
 * Fluoroquinolones, `NDM-5, OmpK35:c.C81del` under Carbapenems — and the
 * published collection keeps the four mutation columns separate. Routing on
 * the gene rather than on the class is what makes
 * `SHV-229 (homolog) +SHV:p.Leu148Phe`, which appears under two classes at
 * once, land in one place.
 */
const MUTATION_COLUMNS = [
  [/^(gyr|par)[a-e]/i, 'Flq_mutations'],
  [/^omp/i, 'Omp_mutations'],
  [/^(mgr|pmr|pho|crr)[abpq]/i, 'Col_mutations'],
  [/^shv/i, 'SHV_mutations'],
];

/** A determinant that names a point mutation rather than a whole gene. */
const MUTATION = /^([A-Za-z0-9_-]+)\s*:\s*[pc]\./;

/**
 * One cell of the AMR table split into the determinants it lists.
 *
 * Determinants are comma-separated, and an allele carrying a mutation is
 * joined to it with a plus.
 *
 * @param {string} cell The cell.
 * @returns {string[]} The determinants.
 */
function determinants(cell) {
  if (!cell || cell === 'None found' || cell === '-') return [];
  return cell
    .split(/[,;]|\s\+(?=\S)/)
    .map(part => part.trim())
    .filter(Boolean);
}

/**
 * Every Kleborate column, in the order the CSV writes them.
 *
 * Only the columns this can fill are filled; the rest keep Kleborate's own
 * defaults so a row is the shape the published collection expects.
 */
const KLEBORATE_COLUMNS = [
  'Genome ID',
  'Genome Name',
  'Kleborate version',
  'Wrapper version',
  'species',
  'species_match',
  'contig_count',
  'N50',
  'largest_contig',
  'total_size',
  'ambiguous_bases',
  'QC_warnings',
  'ST',
  'clonal_complex',
  'gapA',
  'infB',
  'mdh',
  'pgi',
  'phoE',
  'rpoB',
  'tonB',
  'YbST',
  'Yersiniabactin',
  'ybtS',
  'ybtX',
  'ybtQ',
  'ybtP',
  'ybtA',
  'irp2',
  'irp1',
  'ybtU',
  'ybtT',
  'ybtE',
  'fyuA',
  'spurious_ybt_hits',
  'CbST',
  'Colibactin',
  'clbA',
  'clbB',
  'clbC',
  'clbD',
  'clbE',
  'clbF',
  'clbG',
  'clbH',
  'clbI',
  'clbL',
  'clbM',
  'clbN',
  'clbO',
  'clbP',
  'clbQ',
  'spurious_clb_hits',
  'AbST',
  'Aerobactin',
  'iucA',
  'iucB',
  'iucC',
  'iucD',
  'iutA',
  'spurious_abst_hits',
  'SmST',
  'Salmochelin',
  'iroB',
  'iroC',
  'iroD',
  'iroN',
  'spurious_smst_hits',
  'RmST',
  'RmpADC',
  'rmpA',
  'rmpD',
  'rmpC',
  'spurious_rmst_hits',
  'virulence_score',
  'spurious_virulence_hits',
  'rmpA2',
  'AGly_acquired',
  'Col_acquired',
  'Fcyn_acquired',
  'Flq_acquired',
  'Gly_acquired',
  'MLS_acquired',
  'Phe_acquired',
  'Rif_acquired',
  'Sul_acquired',
  'Tet_acquired',
  'Tgc_acquired',
  'Tmt_acquired',
  'Bla_acquired',
  'Bla_inhR_acquired',
  'Bla_ESBL_acquired',
  'Bla_ESBL_inhR_acquired',
  'Bla_Carb_acquired',
  'Bla_chr',
  'SHV_mutations',
  'Omp_mutations',
  'Col_mutations',
  'Flq_mutations',
  'truncated_resistance_hits',
  'spurious_resistance_hits',
  'resistance_score',
  'resistance_class_count',
  'resistance_gene_count',
  'wzi',
  'K_locus',
  'K_type',
  'K_locus_confidence',
  'K_locus_problems',
  'K_locus_identity',
  'K_Missing_expected_genes',
  'O_locus',
  'O_type',
  'O_locus_confidence',
  'O_locus_problems',
  'O_locus_identity',
  'O_Missing_expected_genes',
];

/** The columns Kleborate leaves blank rather than filling with a dash. */
const KLEBORATE_BLANK = new Set([
  'Genome ID',
  'Genome Name',
  'Kleborate version',
  'Wrapper version',
  'species',
  'species_match',
  'contig_count',
  'N50',
  'largest_contig',
  'total_size',
  'ambiguous_bases',
  'QC_warnings',
  'ST',
  'clonal_complex',
  'resistance_score',
  'resistance_class_count',
  'resistance_gene_count',
  'wzi',
  'K_locus',
  'K_type',
  'K_locus_confidence',
  'K_locus_problems',
  'K_locus_identity',
  'K_Missing_expected_genes',
  'O_locus',
  'O_type',
  'O_locus_confidence',
  'O_locus_problems',
  'O_locus_identity',
  'O_Missing_expected_genes',
]);

/**
 * A Kleborate row with every column at its default.
 *
 * @returns {object} The 117 columns.
 */
function emptyKleborateRow() {
  const row = {};
  for (const column of KLEBORATE_COLUMNS) {
    if (KLEBORATE_BLANK.has(column)) row[column] = '';
    else if (column === 'virulence_score') row[column] = '0';
    else row[column] = '-';
  }
  return row;
}

/**
 * Kleborate's virulence score: 0 to 5, by which of the three loci are present.
 *
 * The report states it in prose — `0 - negative for all of yersiniabactin
 * (ybt), colibactin (clb), aerobactin (iuc)` — so the number is read off the
 * front, and derived from the loci only when the prose is missing. Both
 * readings agree with all 48,138 published K. pneumoniae genomes.
 *
 * @param {object} pairs The Virulence section's pairs.
 * @param {object} row The row so far, with the three factors filled in.
 * @returns {string} The score.
 */
function virulenceScore(pairs, row) {
  const stated = /^(\d)/.exec(pairs['Virulence score'] ?? '');
  if (stated) return stated[1];

  const has = factor => row[factor] !== '-' && row[factor] !== '';
  const ybt = has('Yersiniabactin');
  const clb = has('Colibactin');
  const iuc = has('Aerobactin');
  if (iuc && clb) return '5';
  if (iuc && ybt) return '4';
  if (iuc) return '3';
  if (clb) return '2';
  if (ybt) return '1';
  return '0';
}

/**
 * Kleborate's resistance score: 0 to 3, by β-lactamase and colistin.
 *
 * Departure 5. Kleborate's definition — no ESBL and no carbapenemase is 0, an
 * ESBL without a carbapenemase is 1, a carbapenemase is 2, and a
 * carbapenemase alongside colistin resistance is 3 — holds for every one of
 * the 48,138 published K. pneumoniae genomes, which is why it is computed
 * here rather than left at the Python's default of `-`.
 *
 * @param {object} row The row so far, with the resistance columns filled in.
 * @returns {string} The score.
 */
function resistanceScore(row) {
  const has = column => row[column] !== '-' && row[column] !== '';
  const carbapenemase = has('Bla_Carb_acquired');
  const esbl = has('Bla_ESBL_acquired') || has('Bla_ESBL_inhR_acquired');
  const colistin = has('Col_acquired') || has('Col_mutations');
  if (carbapenemase && colistin) return '3';
  if (carbapenemase) return '2';
  if (esbl) return '1';
  return '0';
}

/** The columns Kleborate counts as acquired resistance. */
const ACQUIRED_COLUMNS = [
  'AGly_acquired',
  'Col_acquired',
  'Fcyn_acquired',
  'Flq_acquired',
  'Gly_acquired',
  'MLS_acquired',
  'Phe_acquired',
  'Rif_acquired',
  'Sul_acquired',
  'Tet_acquired',
  'Tgc_acquired',
  'Tmt_acquired',
  'Bla_acquired',
  'Bla_inhR_acquired',
  'Bla_ESBL_acquired',
  'Bla_ESBL_inhR_acquired',
  'Bla_Carb_acquired',
];

/**
 * How many classes and genes the acquired resistance covers.
 *
 * A mutation adds its class where nothing acquired already stands for it —
 * a genome resistant to fluoroquinolones by `GyrA:p.Ser83Ile` alone is still
 * resistant to one class — while `SHV` and `Omp` mutations add none, because
 * the β-lactam classes they act on are counted already.
 *
 * `Bla_chr` is left out: it is K. pneumoniae's own chromosomal β-lactamase,
 * not something the genome acquired. The published collection is of two minds
 * about this — 19,717 of its 48,158 K. pneumoniae genomes count intrinsic SHV
 * as an acquired class and 21,438 do not, at the same `Amrnet_version` — so
 * the counts cannot be reproduced to match it either way. Kleborate's own
 * definition is the one followed here, and a release will move the other
 * 19,717 onto it.
 *
 * @param {object} row The row so far, with the resistance columns filled in.
 * @returns {{resistance_class_count: string, resistance_gene_count: string}}
 *   The two counts.
 */
function resistanceCounts(row) {
  const on = column => row[column] !== '-' && row[column] !== '';
  const classes = new Set(ACQUIRED_COLUMNS.filter(on));
  if (on('Col_mutations')) classes.add('Col_acquired');
  if (on('Flq_mutations')) classes.add('Flq_acquired');

  // Counted per class, as Kleborate counts them: a gene conferring resistance
  // to two classes, like `aac(6')-Ib-cr`, is a hit in each.
  const genes = ACQUIRED_COLUMNS.filter(on).reduce((total, column) => total + row[column].split(';').length, 0);

  return { resistance_class_count: String(classes.size), resistance_gene_count: String(genes) };
}

/**
 * Kleborate: the whole 117-column row, as far as a report can fill it.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The kleborate.csv columns.
 */
export function parseKleborate(report, details, genome) {
  const row = emptyKleborateRow();
  Object.assign(row, identity(genome));

  row.species = first(details?.species);
  row.contig_count = first(details?.contigs);
  row.N50 = first(details?.n50);
  row.total_size = first(details?.length);
  row.ST = first(details?.mlst);

  const qc = sectionPairs(report, 'QC & Stats');
  row.largest_contig = cleanNumber(qc['Largest contig']);

  // Kleborate counts ambiguous bases; the report gives a rate per 100 kbp, so
  // the count is the rate against the genome's own length.
  const rate = Number.parseFloat((qc["N's per 100 kbp"] ?? '').replace(/,/g, ''));
  const length = Number.parseInt(details?.length ?? '', 10);
  if (Number.isFinite(rate) && Number.isFinite(length)) {
    const bases = Math.round((rate * length) / 100_000);
    row.ambiguous_bases = bases > 0 ? `yes (${bases})` : '-';
    if (rate > 0) row.QC_warnings = 'ambiguous_bases';
  }

  Object.assign(row, pick(headedRow(groupTable(report, 'Typing', 'MLST')), KLEBORATE_COLUMNS));

  // Virulence. The table is [Factor, Lineage, ST]: the lineage is what the
  // published collection shows under the factor's own name, and the ST goes in
  // the factor's ST column. Older reports keyed rows by the ST name instead.
  const stColumns = {
    Yersiniabactin: 'YbST',
    Colibactin: 'CbST',
    Aerobactin: 'AbST',
    Salmochelin: 'SmST',
    RmpADC: 'RmST',
  };
  for (const cells of sectionTables(report, 'Virulence')[0]?.rows ?? []) {
    const [factor, lineage, st] = cells;
    if (factor in row) row[factor] = lineage ?? '-';
    if (factor in stColumns && st !== undefined) row[stColumns[factor]] = st === '-' ? '0' : st;
    if (['YbST', 'CbST', 'AbST', 'SmST', 'RmST'].includes(factor)) {
      row[factor] = lineage === '-' ? '0' : (lineage ?? '0');
    }
  }

  const virulence = sectionPairs(report, 'Virulence');
  // `rmp 1; KpVP-1 / -` reads as RmpADC then rmpA2.
  const hypermucoidy = (virulence['Hypermucoidy (RmpADC / rmpA2)'] ?? '').split(' / ');
  if (hypermucoidy.length === 2) {
    if (row.RmpADC === '-') row.RmpADC = hypermucoidy[0].trim() || '-';
    row.rmpA2 = hypermucoidy[1].trim() || '-';
  }
  row.virulence_score = virulenceScore(virulence, row);

  // AMR. Departures 3 and 4 both live here.
  const amr = sectionTables(report, 'AMR')[0];
  if (amr) {
    const acquired = new Map();
    const mutations = new Map();
    const push = (map, column, value) => {
      if (!map.has(column)) map.set(column, []);
      map.get(column).push(value);
    };

    for (const [drug, cell] of amr.rows) {
      const column = ACQUIRED_BY_CLASS[drug];
      for (const found of determinants(cell)) {
        const mutated = MUTATION.exec(found);
        if (mutated) {
          // Departure 3: a mutation is not an acquired gene. Route it on the
          // gene it names, and only fall back to the class's own column where
          // the gene is one Kleborate has no column for.
          const target = MUTATION_COLUMNS.find(([pattern]) => pattern.test(mutated[1]))?.[1];
          if (target) push(mutations, target, found);
          else if (column) push(acquired, column, found);
          continue;
        }
        if (drug === 'Penicillins') {
          // Departure 4: SHV is K. pneumoniae's chromosomal β-lactamase and
          // everything else in the cell was acquired. The cell repeats the
          // ESBLs and carbapenemases of the rows above, so those are left to
          // the columns that already hold them.
          if (/^SHV-/i.test(found)) push(acquired, 'Bla_chr', found);
          else push(acquired, 'Bla_acquired', found);
          continue;
        }
        if (column) push(acquired, column, found);
      }
    }

    // A determinant already reported under its own class is not reported
    // again as a plain penicillinase.
    const elsewhere = new Set(
      ['Bla_ESBL_acquired', 'Bla_ESBL_inhR_acquired', 'Bla_Carb_acquired', 'Bla_inhR_acquired'].flatMap(
        column => acquired.get(column) ?? [],
      ),
    );
    if (acquired.has('Bla_acquired')) {
      const kept = acquired.get('Bla_acquired').filter(found => !elsewhere.has(found));
      if (kept.length) acquired.set('Bla_acquired', kept);
      else acquired.delete('Bla_acquired');
    }

    for (const [column, found] of [...acquired, ...mutations]) {
      row[column] = [...new Set(found)].join(';');
    }

    Object.assign(row, resistanceCounts(row));
    row.resistance_score = resistanceScore(row);
  }

  const lineage = groupPairs(report, 'Typing', 'cgMLST');
  if (lineage['Clonal group']) row.clonal_complex = `CG${lineage['Clonal group']}`;

  const capsule = parseKaptive(report, details, genome);
  row.K_locus = capsule['K locus'];
  row.K_type = capsule['Predicted capsule type'];
  row.K_locus_confidence = capsule['K Confidence'];
  row.O_locus = capsule['O locus'];
  row.O_type = capsule['Predicted O type'];
  row.O_locus_confidence = capsule['O Confidence'];

  return row;
}

/**
 * The entries of an object whose keys are in a list.
 *
 * @param {object} source The object.
 * @param {string[]} allowed The keys to keep.
 * @returns {object} The kept entries.
 */
function pick(source, allowed) {
  const keep = new Set(allowed);
  return Object.fromEntries(Object.entries(source).filter(([key]) => keep.has(key)));
}

// ---------------------------------------------------------------------------
// Plasmids
// ---------------------------------------------------------------------------

/** How PlasmidFinder's table headers are written in plasmidfinder.csv. */
const PLASMID_COLUMNS = {
  'Contig Inc Type': 'Contig',
  'Inc match': 'Inc Match',
  '% Identity': 'Percent Identity',
  '% Coverage': 'Match Coverage',
};

/**
 * PlasmidFinder: one row per replicon found, or one empty row for none.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object[]} The plasmidfinder.csv rows.
 */
export function parsePlasmidfinder(report, details, genome) {
  const table = sectionTables(report, 'Plasmid Inc Types')[0];
  const rows = (table?.rows ?? []).map(cells => {
    const row = identity(genome);
    table.headers.forEach((header, index) => {
      if (header) row[PLASMID_COLUMNS[header] ?? header] = cells[index] ?? '';
    });
    return row;
  });
  return rows.length ? rows : [identity(genome)];
}

// ---------------------------------------------------------------------------
// Neisseria
// ---------------------------------------------------------------------------

/**
 * NG-MAST: the multi-antigen sequence type.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The ngmast.csv columns.
 */
export function parseNgmast(report, details, genome) {
  const pairs = groupPairs(report, 'Typing', 'NG-MAST');
  return {
    ...identity(genome),
    'NG-Mast': first(pairs['NG-Mast'], details?.ngmast),
    POR: first(pairs.POR),
    TBPB: first(pairs.TBPB),
  };
}

/**
 * NG-STAR: the resistance sequence type and its seven alleles.
 *
 * pf-webspyder leaves the ST empty, saying it is not in the table — it is in
 * the subsection's own `Sequence type`, which a flat reading of Typing cannot
 * tell from MLST's, since both are called that.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The ngstar.csv columns.
 */
export function parseNgstar(report, details, genome) {
  const group = subsection(report, 'Typing', 'NG-STAR');
  const pairs = Object.fromEntries(group?.pairs ?? []);
  const table = group?.tables?.[0] ?? sectionTables(report, 'Typing').find(found => found.headers.includes('penA'));
  return {
    ...identity(genome),
    ST: first(pairs['Sequence type'], details?.ngstar),
    ...headedRow(table),
  };
}

// ---------------------------------------------------------------------------
// PAARSNP, for every organism that has it
// ---------------------------------------------------------------------------

/**
 * The PAARSNP table, told apart from the other AMR tables by its subsection.
 *
 * S. Typhi's AMR section holds PAARSNP and ResfinderPlus tables with
 * identical headers, so taking the first table that looks right takes the
 * wrong one half the time.
 *
 * @param {object} report An extracted report.
 * @returns {{table: object|null, version: string}} The table and its library.
 */
function paarsnp(report) {
  const group = subsection(report, 'AMR', 'PAARSNP');
  if (group?.tables?.length) return { table: group.tables[0], version: versionOf(group) };
  const table = sectionTables(report, 'AMR').find(
    found => found.headers.includes('Agent') && found.headers.includes('Inferred resistance'),
  );
  return { table: table ?? null, version: '' };
}

/**
 * Pathogenwatch's inferred phenotype, as the flag the dashboard reads.
 *
 * PAARSNP writes 'Resistant', 'Intermediate' or 'None'. Every published
 * collection stores 1 and 0 instead — S. Typhi, N. gonorrhoeae, S. aureus and
 * S. pneumoniae all do — and the client rules compare against it as such:
 * drugRulesSP asks whether `x[column]?.toString() !== '1'`. A phenotype string
 * never matches, so writing it through leaves resistance prevalence at zero.
 *
 * The reports carry four values, and how each one lands is a curation
 * decision, settled against the published data or by AMRnet's curators:
 *
 *   Resistant     1.
 *   Inducible     1. Inducible clindamycin resistance in S. aureus: the
 *                 erm-mediated MLSb phenotype a D-test picks up. CLSI and
 *                 IDSA both say to report it as clindamycin resistant,
 *                 because clindamycin therapy selects for the constitutive
 *                 phenotype and the treatment fails. AMRnet's curators chose
 *                 this in December 2026. It is a deliberate departure from
 *                 the published data, which wrote 0 for all 1,500 of these
 *                 genomes, so S. aureus clindamycin prevalence rises against
 *                 what the live dashboard shows today.
 *   Intermediate  0. AMRnet's curators considered counting it as resistant
 *                 alongside Inducible and chose not to, in December 2026, so
 *                 this is a decision and not only inherited behaviour. It
 *                 matches what the published data did: across 696
 *                 S. pneumoniae genomes in both it and a fresh download, the
 *                 previous pipeline wrote 0 in 45 of 48 cases. A curated
 *                 effect in the Pathogenwatch library, whose only effects are
 *                 RESISTANT, INTERMEDIATE and INTERMEDIATE_ADDITIVE; 1,310 of
 *                 8,000 S. pneumoniae genomes have one, mostly Co-Trimoxazole.
 *                 Counting it as resistant would take S. pneumoniae
 *                 co-trimoxazole from 24.4% to 38.2%.
 *   None          0. The agent has no determinant.
 *
 * S. pneumoniae's beta-lactam MICs are untouched by this: they are predicted
 * values like '<= 0.03' and come from parseSpnPbpAmr, not from this table.
 *
 * @param {string|null|undefined} phenotype The cell PAARSNP reported.
 * @returns {number} 1 when resistant or inducibly resistant, 0 otherwise.
 */
const RESISTANT_CALLS = new Set(['resistant', 'inducible']);

export function resistanceFlag(phenotype) {
  return RESISTANT_CALLS.has(
    String(phenotype ?? '')
      .trim()
      .toLowerCase(),
  )
    ? 1
    : 0;
}

/**
 * PAARSNP: an inferred phenotype per agent.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The paarsnp.csv columns.
 */
export function parsePaarsnp(report, details, genome) {
  const { table, version } = paarsnp(report);
  const row = { ...identity(genome), Version: '', 'Library Version': version };
  for (const [agent, resistance] of table?.rows ?? []) {
    if (agent) row[agent] = resistanceFlag(resistance);
  }
  return row;
}

/**
 * A substitution: a residue, its position, and what replaced it — `S84L`,
 * `D87G`, or the lowercase `a2062g` of a ribosomal base. Anchored so it has to
 * begin a part of the name, or `cat_pC194` would look like one.
 */
const SUBSTITUTION = /(^|[_/])[A-Za-z]\d+[A-Za-z](\b|[_/]|$)/;

/** An insertion, deletion, truncation or promoter change, named as such. */
const CHANGE = /(^|_)(ins|insert|del|dup|promoter|trunc|fs)/i;

/**
 * Whether a determinant is a mutation rather than an acquired gene.
 *
 * This used to ask whether the name contained an underscore, which is true of
 * `gyrA_S84L` and worked for S. Typhi and N. gonorrhoeae, whose acquired genes
 * are written `blaTEM-1D` and `mefA`. It is also true of S. pneumoniae's gene
 * names — `tetM_12`, `mefA_10`, `cat_pC194`, `aph_3'_III_1` — so every
 * acquired gene it has landed in `Variants`, and `Acquired` held only the
 * handful without one. The published collection splits them correctly, and the
 * dashboard reads `Acquired` for the AMR marker plots, so kanamycin had no
 * marker at all: its determinant is `aph_3'_III_1`, in 477 of the 509
 * kanamycin-resistant genomes.
 *
 * What a mutation actually looks like is the change written after the gene, so
 * that is what this asks.
 *
 * @param {string} determinant One determinant, as PAARSNP names it.
 * @returns {boolean} True when it describes a change rather than a gene.
 */
function isVariant(determinant) {
  return SUBSTITUTION.test(determinant) || CHANGE.test(determinant);
}

/**
 * PAARSNP determinants: the genes and mutations behind the phenotypes.
 *
 * The published collections keep these apart — S. aureus has `Acquired`
 * holding `blaZ,mecA` and `Variants` holding `grlA_S80F,gyrA_S84L` — so the
 * determinants are split on the underscore-and-substitution shape the
 * variants are written in, rather than all landing in `Acquired` as they do
 * in pf-webspyder.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The paarsnp-snps-genes.csv columns.
 */
export function parsePaarsnpSnpsGenes(report, details, genome) {
  const { table, version } = paarsnp(report);
  const column = table?.headers?.indexOf('Known determinants') ?? -1;

  const variants = new Set();
  const acquired = new Set();
  if (column >= 0) {
    for (const cells of table.rows) {
      for (const found of determinants(cells[column])) {
        if (isVariant(found)) variants.add(found);
        else acquired.add(found);
      }
    }
  }

  return {
    ...identity(genome),
    Version: '',
    'Library Version': version,
    Variants: [...variants].join(','),
    Acquired: [...acquired].join(','),
  };
}

// ---------------------------------------------------------------------------
// Salmonella Typhi
// ---------------------------------------------------------------------------

/**
 * Genotyphi: the S. Typhi genotype.
 *
 * pf-webspyder has no parser for this, because the collection it was built
 * for is K. pneumoniae. It is here because the genotype is what the S. Typhi
 * dashboard groups by — `4.3.1.1.EA1`, and `H58` is one of these — and no
 * other analysis carries it.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The genotyphi.csv columns.
 */
export function parseGenotyphi(report, details, genome) {
  const pairs = groupPairs(report, 'Typing', 'Genotyphi');
  return {
    ...identity(genome),
    Version: '',
    Genotype: first(pairs.Genotype, details?.genotype),
  };
}

// ---------------------------------------------------------------------------
// Streptococcus
// ---------------------------------------------------------------------------

/**
 * Serotype: SeroBA's call.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The serotype.csv columns.
 */
export function parseSerotype(report, details, genome) {
  const pairs = groupPairs(report, 'Typing', 'Serotype');
  return {
    ...identity(genome),
    Version: '',
    Serotype: first(pairs.Serotype, pairs['Predicted serotype'], details?.serotype),
  };
}

/**
 * PopPUNK: the GPSC strain call.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The poppunk.csv columns.
 */
export function parsePoppunk(report, details, genome) {
  const pairs = groupPairs(report, 'Typing', 'Strain');
  return {
    ...identity(genome),
    Lineage: first(details?.poppunk, pairs.GSPC, pairs.GPSC),
  };
}

/**
 * SPN-PBP-AMR: predicted β-lactam MICs and the PBP alleles behind them.
 *
 * @param {object} report An extracted report.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} The spn-pbp-amr.csv columns.
 */
export function parseSpnPbpAmr(report, details, genome) {
  const row = { ...identity(genome), Version: '' };

  const group = subsection(report, 'AMR', 'PBP');
  const table =
    group?.tables?.[0] ?? sectionTables(report, 'AMR').find(found => found.headers.includes('Predicted MIC'));
  for (const [agent, mic] of table?.rows ?? []) {
    if (agent) row[agent] = mic ?? '';
  }

  const pbp = groupPairs(report, 'Typing', 'PBP');
  for (const allele of ['PBP1a', 'PBP2b', 'PBP2x']) {
    if (pbp[allele] !== undefined) row[allele] = pbp[allele];
  }
  return row;
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

/**
 * Every parser, under the name Pathogenwatch gives its download.
 */
export const PARSERS = {
  'Species Prediction': parseSpeciator,
  'Stats (QUAST)': parseMetrics,
  'Core Summary': parseCore,
  MLST: parseMlst,
  Kaptive: parseKaptive,
  Kleborate: parseKleborate,
  'Klebsiella LIN Codes': parseKlebsiellaLincodes,
  cgMLST: parseCgmlst,
  PlasmidFinder: parsePlasmidfinder,
  'NG-MAST': parseNgmast,
  'NG-STAR': parseNgstar,
  PAARSNP: parsePaarsnp,
  'PAARSNP SNPs/Genes': parsePaarsnpSnpsGenes,
  Genotyphi: parseGenotyphi,
  Serotype: parseSerotype,
  PopPUNK: parsePoppunk,
  'SPN-PBP-AMR': parseSpnPbpAmr,
};

/**
 * Which analyses each organism's report carries.
 *
 * Taken from the live reports rather than guessed: S. pneumoniae has no Core
 * Stats section and no plasmid table, K. pneumoniae has no PAARSNP, and only
 * N. gonorrhoeae has NG-MAST and NG-STAR.
 */
export const ANALYSES = {
  kpneumo: [
    'Species Prediction',
    'Stats (QUAST)',
    'Core Summary',
    'MLST',
    'Kaptive',
    'Kleborate',
    'Klebsiella LIN Codes',
    'cgMLST',
    'PlasmidFinder',
  ],
  saureus: [
    'Species Prediction',
    'Stats (QUAST)',
    'Core Summary',
    'MLST',
    'PAARSNP',
    'PAARSNP SNPs/Genes',
    'PlasmidFinder',
  ],
  strepneumo: [
    'Species Prediction',
    'Stats (QUAST)',
    'MLST',
    'PAARSNP',
    'PAARSNP SNPs/Genes',
    'Serotype',
    'PopPUNK',
    'SPN-PBP-AMR',
  ],
  styphi: [
    'Species Prediction',
    'Stats (QUAST)',
    'Core Summary',
    'MLST',
    'Genotyphi',
    'PAARSNP',
    'PAARSNP SNPs/Genes',
    'PlasmidFinder',
  ],
  ngono: [
    'Species Prediction',
    'Stats (QUAST)',
    'Core Summary',
    'MLST',
    'NG-MAST',
    'NG-STAR',
    'PAARSNP',
    'PAARSNP SNPs/Genes',
  ],
};

/**
 * Read a genome's report into every analysis its organism has.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} report An extracted report, from ./report.js.
 * @param {object} details The genome's details payload.
 * @param {object} genome The genome's uuid and name.
 * @returns {object} Analysis name to its row, or to its rows where an
 *   analysis reports more than one per genome.
 */
export function parseAnalyses(organism, report, details, genome) {
  const wanted = ANALYSES[organism];
  if (!wanted) throw new Error(`analyses: '${organism}' has no analyses configured`);

  const parsed = {};
  for (const name of wanted) {
    parsed[name] = PARSERS[name](report, details, genome);
  }
  return parsed;
}

/**
 * The analyses that report one row per genome, rather than one per finding.
 *
 * @param {object} row An analysis row or rows.
 * @returns {boolean} Whether it is a single row.
 */
function single(row) {
  return !Array.isArray(row);
}

/**
 * One downloaded genome flattened into one row, as a CSV download would have
 * it.
 *
 * The harmonisation stage reads columns — `Genome Name`, `Country`, `Date`,
 * `ST` — off a flat row, which is what a Pathogenwatch CSV gave it before the
 * CSV endpoint stopped working. A downloaded genome is not flat: it is a
 * details payload, a report and a project. This is the join between the two.
 *
 * Several analyses have a column called `Version`, meaning a different
 * version each time, so those are qualified by the analysis that reported
 * them. PlasmidFinder reports one row per replicon and so stays a list.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} genome A downloaded genome: uuid, details, report, project.
 * @returns {object} The flat row.
 */
export function genomeRow(organism, genome) {
  const { uuid, details, report, project, projectId } = genome;
  const name = details?.name ?? genome.name ?? '';
  const identifiers = { uuid, name };

  const row = {
    'Genome ID': uuid ?? '',
    'Genome Name': name,
    ...(project !== undefined ? { Project: project } : {}),
    ...(projectId !== undefined ? { 'Project ID': projectId } : {}),
    'Run accession': details?.runAccession ?? '',
    'Sample accession': details?.sampleAccession ?? '',
    'Study accession': details?.studyAccession ?? '',
    // The curators' own metadata, as they entered it: Date, Country and
    // whatever else that collection carries.
    ...Object.fromEntries(section(report, 'Metadata')?.pairs ?? []),
  };

  for (const [analysis, parsed] of Object.entries(parseAnalyses(organism, report, details, identifiers))) {
    if (!single(parsed)) {
      row[analysis] = parsed;
      continue;
    }
    for (const [column, value] of Object.entries(parsed)) {
      if (column === 'Genome ID' || column === 'Genome Name') continue;
      row[/^(Library )?Version$/.test(column) ? `${analysis} ${column}` : column] = value;
    }
  }

  return row;
}

/**
 * Whether a report holds the sections an organism's analyses need.
 *
 * A genome whose report came back half-drawn should not be published as one
 * with nothing found, so this is what the runner checks before keeping it.
 *
 * @param {string} organism AMRnet collection key.
 * @param {object} report An extracted report.
 * @returns {string[]} The sections that are missing, empty where none are.
 */
export function missingSections(organism, report) {
  const needed = {
    kpneumo: ['Typing', 'AMR', 'Virulence', 'QC & Stats', 'Organism'],
    saureus: ['Typing', 'AMR', 'QC & Stats', 'Organism'],
    strepneumo: ['Typing', 'AMR', 'QC & Stats', 'Organism'],
    styphi: ['Typing', 'AMR', 'QC & Stats', 'Organism'],
    ngono: ['Typing', 'AMR', 'QC & Stats', 'Organism'],
  }[organism];
  if (!needed) return [];
  return needed.filter(label => !section(report, label));
}
