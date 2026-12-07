// Ciprofloxacin mechanism matcher — the genotype equivalent of the ECOFF NWT
// threshold. One copy, imported by everything that needs it.
//
// Count how many ';'-separated quinolone-resistance determinants a Quinolone
// cell carries. CipNS = ≥1 determinant; CipR = ≥2 determinants from different
// loci (two gyrA mutations at different codons count as two).
//
// The reviewer's genotype-only logic applies to E. coli / Shigella / decoli
// only: count gyrA and parC QRDR mutations (not gyrB/parE) and any qnr gene
// (qnrA/B/C/D/S); aac(6')-Ib-cr is EXCLUDED — on its own it does not meet the
// non-susceptibility threshold (wildtype + S, ECO1001).
//
// Other organisms sharing the ECOLI rule set (non-typhoidal Salmonella:
// senterica / sentericaints) keep the prior broader matcher (gyrA/B + parC/E +
// aac(6')-Ib-cr) until a Salmonella-specific spec is provided. The `organism`
// argument selects which matcher applies.
//
// This file used to be three near-identical copies (Dashboard/filters.js,
// StratifiedResistanceGraph, and an implicit gap in util/resistance.js, which
// simply refused to score Ciprofloxacin at all). Keeping one copy is the only
// way the same genome gets the same call in every plot.
const QRDR_STRICT_RE = /gyrA|parC/i; // ecoli/shige/decoli (reviewer)
const QRDR_LEGACY_RE = /gyr[AB]|par[CE]/i; // salmonella (unchanged)
const AAC_CR_RE = /aac.*Ib.*cr/i; // legacy matcher only
const QNR_RE = /qnr[A-Z]/i;

export const STRICT_CIP_ORGANISMS = ['ecoli', 'shige', 'decoli'];

function isQuinoloneMarker(gene, strict) {
  if (QNR_RE.test(gene)) return true;
  if (strict) return QRDR_STRICT_RE.test(gene);
  return QRDR_LEGACY_RE.test(gene) || AAC_CR_RE.test(gene);
}

/** The quinolone-resistance determinants named in a Quinolone cell. */
export function extractQuinoloneMarkers(raw, organism) {
  if (!raw || raw === '-' || raw === 'ND') return [];
  const strict = STRICT_CIP_ORGANISMS.includes(organism);
  const out = [];
  String(raw)
    .split(';')
    .forEach(entry => {
      const gene = entry.trim();
      if (gene && isQuinoloneMarker(gene, strict)) out.push(gene);
    });
  return out;
}

/** How many quinolone-resistance determinants a Quinolone cell carries. */
export function countQuinoloneMarkers(raw, organism) {
  return extractQuinoloneMarkers(raw, organism).length;
}
