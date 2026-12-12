#!/usr/bin/env node
/*
 * Build the Shigella LINcode → lineage lookup files from the source TSV.
 *
 *   node scripts/build-shige-lincode-lookup.mjs
 *
 * Input : client/src/data/lincode_shigella_lineages.tsv   (source of truth)
 * Output: client/src/data/lincode_shigella_lineages.json  (Genotype prevalence)
 *         client/src/data/lincode_shigella_lookup.json    (AMR Insights graphs)
 *
 * Matching rule (see deriveShigeLincode in util/shigeLincode.js): a genome's
 * 13-segment LINcode is truncated to `level` segments and compared to `prefix`.
 *
 * Two lineage dimensions are produced per prefix:
 *   - numeric : the hierarchical LINcode genotype ("3.6.1.1.1", "2.3.5") or,
 *               for the species typed by serotype rather than by a genotype
 *               scheme, the serotype-derived label ("Sb20", "Sd1", "linA").
 *               This is what the dashboard shows.
 *   - alias   : the named clade ("CipR.SEA", "Central Asia III") — S. sonnei
 *               only. Kept for traceability; the dashboard stopped showing the
 *               alias dimension in the July 2026 review.
 *
 * The December 2026 source table splits those two into their own columns
 * (`lineage_label_numeric` / `lineage_label_text`), so they no longer have to
 * be told apart by "does the label start with a digit". Where a species has no
 * numeric scheme the numeric slot is filled from the text column, which is what
 * keeps Sb/Sd/linA labels visible in the dashboard.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '../client/src/data');
const TSV = join(DATA, 'lincode_shigella_lineages.tsv');
const OUT_LINEAGES = join(DATA, 'lincode_shigella_lineages.json');
const OUT_LOOKUP = join(DATA, 'lincode_shigella_lookup.json');

// Prefixes the source table flags as unusable, excluded on the table's own
// advice. Quoted from its `note` column so the reason travels with the code:
//
//   0-0-0-0-1-0-0-0-0  "NOT SPECIFIC: 33 EIEC reference genomes sit in a prefix
//                       with 8,090 genomes, 99.8% non-Shigella E. coli (E. coli
//                       field cannot confirm EIEC pathovar). Needs a deeper
//                       prefix before use."
//   0-0-17-0-0-0-0-2-9 "All 11 genomes carry the S. boydii species label; the 6
//                       EIEC-O164 reference genomes fall in an S. boydii
//                       cluster. Check serotype (Sb13/O164?) before use."
//
// Both would hand a label to genomes that are not the lineage named, so they
// stay out until the upstream table resolves them.
const EXCLUDED_PREFIXES = new Set(['0-0-0-0-1-0-0-0-0', '0-0-17-0-0-0-0-2-9']);

// Species label in the table -> the two-letter code the graphs prefix labels
// with, and the typing scheme each species is named under.
const SPECIES_CODES = [
  [/sonnei/i, 'Ss'],
  [/flexneri/i, 'Sf'],
  [/boydii/i, 'Sb'],
  [/dysenteriae/i, 'Sd'],
  [/EIEC/i, 'EIEC'],
];
const TYPING_SCHEMES = {
  Sf: 'FlexIt (Hawkey et al., in prep)',
  Ss: 'Hawkey 2021 genotypes',
  Sd: 'Serotype (Enterobase)',
  Sb: 'Serotype (Enterobase)',
  EIEC: 'Serotype (Enterobase)',
};

const speciesCodeOf = species => SPECIES_CODES.find(([re]) => re.test(species ?? ''))?.[1] ?? '';
const isNumericLabel = s => /^[\d.]+$/.test(s);
const blank = s => !s || s === 'NA' || s === '-';

const lines = readFileSync(TSV, 'utf8').trim().split('\n');
const header = lines[0].split('\t');
const col = name => {
  const i = header.indexOf(name);
  if (i === -1) throw new Error(`${TSV}: missing required column '${name}'`);
  return i;
};
const IDX = {
  species: col('species'),
  prefix: col('prefix'),
  level: col('level'),
  text: col('lineage_label_text'),
  numeric: col('lineage_label_numeric'),
  serotype: col('serotype'),
  purity: col('purity'),
  note: col('note'),
};
const exportDateIdx = header.indexOf('source_export_date');

const byPrefix = new Map();
const skipped = [];
let exportDate = '';

for (const line of lines.slice(1)) {
  if (!line.trim()) continue;
  const f = line.split('\t');
  const prefix = f[IDX.prefix];
  const level = parseInt((f[IDX.level] ?? '').replace(/^l/, ''), 10);
  if (!prefix || Number.isNaN(level)) continue;
  if (exportDateIdx !== -1 && !exportDate) exportDate = f[exportDateIdx] ?? '';

  if (EXCLUDED_PREFIXES.has(prefix)) {
    skipped.push({ prefix, note: f[IDX.note] ?? '' });
    continue;
  }

  const species = f[IDX.species];
  const code = speciesCodeOf(species);
  // The text column can carry several names for one prefix, semicolon-joined
  // ("Global III Israel;Israel III"); take them apart before classifying.
  const tokens = (f[IDX.text] ?? '')
    .split(';')
    .map(s => s.trim())
    .filter(Boolean);

  // Species with a numeric genotype scheme (S. sonnei, S. flexneri) take the
  // numeric column; the others are typed by serotype, so their only label is
  // the text one and it belongs in the numeric slot or the dashboard drops it.
  let numeric = blank(f[IDX.numeric]) ? null : f[IDX.numeric].trim();
  if (!numeric) {
    numeric = code === 'Ss' || code === 'Sf' ? (tokens.find(isNumericLabel) ?? null) : (tokens[0] ?? null);
  }
  // Tokens run parent clade first, most specific last ("Global III Israel;
  // Israel III"), so read from the end for the name that identifies the lineage.
  const alias = [...tokens].reverse().find(tk => tk !== numeric && !isNumericLabel(tk)) ?? null;

  if (!byPrefix.has(prefix)) {
    byPrefix.set(prefix, {
      prefix,
      level,
      species,
      numeric,
      alias,
      // Not written to the lineages file; used for the lookup file below.
      _code: code,
      _serotype: blank(f[IDX.serotype]) ? null : f[IDX.serotype].trim(),
      _purity: Number.parseFloat(f[IDX.purity]),
      _note: (f[IDX.note] ?? '').trim(),
    });
  }
}

// Most-specific (longest level) first, so derivation prefers finer matches.
// Prefix breaks ties, so a reordered source table does not reshuffle the output
// and every regeneration produces a reviewable diff.
const entries = [...byPrefix.values()].sort((a, b) => b.level - a.level || a.prefix.localeCompare(b.prefix));

const lineages = entries.map(({ prefix, level, species, numeric, alias }) => ({
  prefix,
  level,
  species,
  numeric,
  alias,
}));

// The AMR Insights LINcode graphs key straight off the raw truncated LINcode,
// so this file is a plain prefix -> entry map.
//
// `lineage` leads with the genotype, which is what the dashboard's Genotype
// prevalence shows and what identifies the row, and carries the named clade in
// brackets, which is how the literature refers to it: "3.7.18 (Global III)".
// The clade name alone is a parent of many genotypes — nine distinct LINcode_9
// rows were all labelled "Global III", with nothing to tell them apart.
function displayLabel(numeric, alias) {
  if (!numeric) return alias;
  if (!alias || alias === numeric) return numeric;
  // Some names already lead with the genotype ("3.1 (CipR clade)"); don't repeat it.
  if (alias.startsWith(numeric)) return alias;
  return `${numeric} (${alias})`;
}

const lookup = {};
for (const e of entries) {
  lookup[e.prefix] = {
    lineage: displayLabel(e.numeric, e.alias),
    serotype: e._serotype,
    speciesCode: e._code,
    typingScheme: TYPING_SCHEMES[e._code] ?? '',
    purity: Number.isNaN(e._purity) ? null : e._purity,
  };
}

writeFileSync(OUT_LINEAGES, JSON.stringify(lineages, null, 2) + '\n');
writeFileSync(OUT_LOOKUP, JSON.stringify(lookup, null, 2) + '\n');

console.log(`Source table export: ${exportDate || 'unknown'}`);
console.log(
  `Wrote ${lineages.length} prefixes ` +
    `(${lineages.filter(e => e.numeric).length} with a genotype, ${lineages.filter(e => e.alias).length} with a named clade).`,
);
console.log(`  ${OUT_LINEAGES}`);
console.log(`  ${OUT_LOOKUP}`);
if (skipped.length) {
  console.log(`\nExcluded ${skipped.length} prefix(es) the source table flags as unusable:`);
  for (const s of skipped) console.log(`  ${s.prefix}: ${s.note}`);
}
const flagged = entries.filter(e => e._note && !/^Low species_purity_all/.test(e._note));
if (flagged.length) {
  console.log(`\nKept, but carrying a caveat in the source table:`);
  for (const e of flagged) console.log(`  ${e.prefix} (${e._code} ${e.numeric}): ${e._note}`);
}
