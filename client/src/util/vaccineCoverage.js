/**
 * Vaccine coverage definitions and maths, shared by the Vaccine Coverage panel.
 *
 * Everything a reviewer might want to argue about (which serotype belongs to
 * which formulation, which reference says so) lives in THIS file, so the
 * graphs stay presentation-only and a curator can correct the science in one
 * place without touching React.
 *
 * Every formulation carries a `citation` that the UI renders behind a help
 * icon, so a user can always see where a list came from.
 */

// ---------------------------------------------------------------------------
// References
// ---------------------------------------------------------------------------

export const REFERENCES = {
  pcvWho: {
    key: 'pcvWho',
    label: 'WHO pneumococcal vaccines position paper (2019)',
    detail:
      'Pneumococcal conjugate vaccines in infants and children under 5 years of age: WHO position paper – February 2019. Wkly Epidemiol Rec 94(8):85-104.',
    url: 'https://www.who.int/publications/i/item/WER9408',
  },
  pcv15pcv20: {
    key: 'pcv15pcv20',
    label: 'PCV15 / PCV20 serotype composition',
    detail:
      'Serotype composition of PCV15 (V114) and PCV20 (PF-06482077) as licensed by the FDA/EMA. PCV15 adds 22F and 33F to PCV13; PCV20 adds 8, 10A, 11A, 12F and 15B.',
    url: 'https://www.fda.gov/vaccines-blood-biologics/vaccines/vaxneuvance',
  },
  pcv21: {
    key: 'pcv21',
    label: 'PCV21 (V116) serotype composition',
    detail:
      'V116, a 21-valent pneumococcal conjugate vaccine designed for adults, covering serotypes largely responsible for adult disease, including 15A, 15C, 16F, 23A, 23B, 24F, 31 and 35B which are not in PCV20.',
    url: 'https://www.fda.gov/vaccines-blood-biologics/vaccines/capvaxive',
  },
  kleb4v: {
    key: 'kleb4v',
    label: 'Kleb4V tetravalent O-antigen bioconjugate (phase I/II)',
    detail:
      'Kleb4V contains O-antigen polysaccharides of four predominant K. pneumoniae O serotypes (historic names O1v1, O2a, O2afg, O3b). First-in-human phase I/II trial NCT04959344.',
    url: 'https://clinicaltrials.gov/study/NCT04959344',
  },
  kleb7v: {
    key: 'kleb7v',
    label: 'Heptavalent O-antigen bioconjugate (preclinical)',
    detail:
      'A preclinical heptavalent bioconjugate targeting the O1v1, O1v2, O2v1, O2v2, O3, O3b and O5 O-antigen subtypes of K. pneumoniae.',
    url: 'https://www.biorxiv.org/content/10.1101/2023.12.12.571344',
  },
  oNomenclature: {
    key: 'oNomenclature',
    label: 'K. pneumoniae O-antigen nomenclature (Whitfield et al. 2025)',
    detail:
      'O-antigen polysaccharides in Klebsiella pneumoniae: structures and molecular basis for antigenic diversity. Microbiol Mol Biol Rev. The O types shown here use this nomenclature, as called by Kaptive v3; historic names such as O1v1 and O2afg map onto it and are listed with each formulation.',
    url: 'https://journals.asm.org/doi/full/10.1128/mmbr.00090-23',
  },
  kaptive: {
    key: 'kaptive',
    label: 'Kaptive v3 — K and O locus typing',
    detail:
      'K locus, O locus and predicted O type are called by Kaptive v3 from the assembly. Genomes whose locus could not be typed with confidence are reported as untypeable and excluded from the coverage denominator.',
    url: 'https://kaptive.readthedocs.io/',
  },
  serotypeReplacement: {
    key: 'serotypeReplacement',
    label: 'Serotype replacement after PCV introduction',
    detail:
      'Vaccine-type disease falls after conjugate vaccine introduction while non-vaccine types expand to occupy the freed niche, which can erode net impact and shift the resistance burden onto non-vaccine types.',
    url: 'https://www.who.int/publications/i/item/WER9408',
  },
};

// ---------------------------------------------------------------------------
// S. pneumoniae — PCV formulations
// ---------------------------------------------------------------------------

/** Strip a leading zero from the numeric prefix: "06B" -> "6B", "09V" -> "9V". */
export function normalizeSerotype(st) {
  if (st === null || st === undefined) return st;
  return st
    .toString()
    .trim()
    .replace(/^0+(\d)/, '$1');
}

const PCV7 = ['4', '6B', '9V', '14', '18C', '19F', '23F'];
const PCV10 = [...PCV7, '1', '5', '7F'];
const PCV13 = [...PCV10, '3', '6A', '19A'];
const PCV15 = [...PCV13, '22F', '33F'];
const PCV20 = [...PCV15, '8', '10A', '11A', '12F', '15B'];
// V116 is an adult vaccine: it drops four paediatric types in PCV20 (4, 6B,
// 9V, 14, 18C, 19F, 23F are partly retained) and adds eight adult types.
// Modelled here as the licensed 21-valent composition.
const PCV21 = [
  '3',
  '6A',
  '7F',
  '8',
  '9N',
  '10A',
  '11A',
  '12F',
  '15A',
  '15B',
  '15C',
  '16F',
  '17F',
  '19A',
  '20',
  '22F',
  '23A',
  '23B',
  '24F',
  '31',
  '33F',
  '35B',
];

/**
 * PCV formulations, in increasing valency. `set` is the full (cumulative where
 * the product is cumulative) serotype list; `addedOver` names the previous
 * formulation so the UI can show the incremental gain of moving up a valency.
 */
export const PCV_FORMULATIONS = [
  { key: 'pcv7', label: 'PCV7', serotypes: PCV7, addedOver: null, colour: '#e65c00', citation: 'pcvWho' },
  { key: 'pcv10', label: 'PCV10', serotypes: PCV10, addedOver: 'pcv7', colour: '#00796b', citation: 'pcvWho' },
  { key: 'pcv13', label: 'PCV13', serotypes: PCV13, addedOver: 'pcv10', colour: '#1565c0', citation: 'pcvWho' },
  { key: 'pcv15', label: 'PCV15', serotypes: PCV15, addedOver: 'pcv13', colour: '#2e7d32', citation: 'pcv15pcv20' },
  { key: 'pcv20', label: 'PCV20', serotypes: PCV20, addedOver: 'pcv15', colour: '#7b1fa2', citation: 'pcv15pcv20' },
  { key: 'pcv21', label: 'PCV21 (V116)', serotypes: PCV21, addedOver: null, colour: '#c2185b', citation: 'pcv21' },
];

export const PCV_BY_KEY = Object.fromEntries(PCV_FORMULATIONS.map(f => [f.key, f]));

/** Serotype -> lowest-valency PCV that first covers it (for colour bands). */
const PCV_TIER_ORDER = ['pcv7', 'pcv10', 'pcv13', 'pcv15', 'pcv20'];
const PCV_TIER_SETS = PCV_TIER_ORDER.map(key => ({ key, set: new Set(PCV_BY_KEY[key].serotypes) }));

export function pcvTierOf(serotype) {
  const st = normalizeSerotype(serotype);
  if (!st) return null;
  const hit = PCV_TIER_SETS.find(tier => tier.set.has(st));
  return hit ? PCV_BY_KEY[hit.key] : null;
}

/** Serotype display order: PCV20 in tier order, i.e. the order Kat asked for. */
export const SEROTYPE_ORDER = PCV20;

// ---------------------------------------------------------------------------
// K. pneumoniae — O-antigen formulations
// ---------------------------------------------------------------------------

/**
 * O types are reported by Kaptive v3 in the Whitfield et al. 2025
 * nomenclature, e.g. "O1αβ,2α", "O2β", "O3γ". Vaccine candidates were
 * specified in the older names (O1v1, O2a, O2afg, O3b). The serogroup is the
 * stable part, so coverage is computed on the SEROGROUP (O1, O2, O3, O4, O5…)
 * and the subtype is shown for transparency.
 *
 * NOTE FOR REVIEW: the subtype-level mapping between historic candidate names
 * and the new nomenclature is not settled in the literature; Kaptive's own
 * legacy table and the 2025 review label some rows differently. Serogroup-level
 * coverage (used here) is unaffected by that disagreement. Confirm with the
 * Kleborate/Kaptive team before reporting subtype-level coverage.
 */
export function oSerogroupsOf(oType) {
  if (!oType) return [];
  const raw = oType.toString().trim();
  if (!raw || raw === '-' || /^unknown/i.test(raw) || /^untypeable/i.test(raw)) return [];
  // "O1αβ,2α" describes an antigen carrying both O1 and O2α determinants.
  // Split on the comma and read the leading digits of each part.
  const groups = new Set();
  raw
    .replace(/^O/, '')
    .split(',')
    .forEach(part => {
      const m = part.match(/^\s*(\d+)/);
      if (m) groups.add(`O${m[1]}`);
    });
  return [...groups];
}

export function isTypeableOType(oType) {
  return oSerogroupsOf(oType).length > 0;
}

export const KLEB_FORMULATIONS = [
  {
    key: 'kleb4v',
    label: 'Kleb4V (tetravalent)',
    serogroups: ['O1', 'O2', 'O3'],
    historicNames: 'O1v1, O2a, O2afg, O3b',
    addedOver: null,
    colour: '#1565c0',
    citation: 'kleb4v',
    note: 'Phase I/II. Trial antigens are subtypes of serogroups O1, O2 and O3; coverage here is at serogroup level.',
  },
  {
    key: 'kleb4vPlusO5',
    label: 'Kleb4V + O5',
    serogroups: ['O1', 'O2', 'O3', 'O5'],
    historicNames: 'O1v1, O2a, O2afg, O3b, O5',
    addedOver: 'kleb4v',
    colour: '#2e7d32',
    citation: 'kleb4v',
    note: 'Adding O5 has been modelled as a route to higher coverage.',
  },
  {
    key: 'kleb7v',
    label: 'Heptavalent (preclinical)',
    serogroups: ['O1', 'O2', 'O3', 'O5'],
    historicNames: 'O1v1, O1v2, O2v1, O2v2, O3, O3b, O5',
    addedOver: null,
    colour: '#7b1fa2',
    citation: 'kleb7v',
    note: 'Seven subtypes across serogroups O1, O2, O3 and O5. At serogroup level it matches Kleb4V + O5; the extra valency buys subtype breadth, not new serogroups.',
  },
  {
    key: 'o1o2o3o4o5',
    label: 'O1+O2+O3+O4+O5',
    serogroups: ['O1', 'O2', 'O3', 'O4', 'O5'],
    historicNames: null,
    addedOver: 'kleb4vPlusO5',
    colour: '#c2185b',
    citation: 'kleb4v',
    note: 'Hypothetical formulation: the modelled ceiling for O-antigen based coverage.',
  },
];

export const KLEB_BY_KEY = Object.fromEntries(KLEB_FORMULATIONS.map(f => [f.key, f]));

// ---------------------------------------------------------------------------
// Coverage maths
// ---------------------------------------------------------------------------

/**
 * Wilson score 95% confidence interval for a proportion, as a percentage.
 * Behaves at small n and at proportions near 0 or 1, where the normal
 * approximation does not.
 */
export function wilsonCI(successes, total) {
  if (!total) return { lower: 0, upper: 0 };
  const p = successes / total;
  const z = 1.96;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const centre = (p + z2 / (2 * total)) / denom;
  const margin = (z / denom) * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total));
  return {
    lower: Math.max(0, (centre - margin) * 100),
    upper: Math.min(100, (centre + margin) * 100),
  };
}

/**
 * Coverage of one formulation over a set of genomes.
 *
 * @param items     genome records
 * @param isCovered predicate: record -> boolean (in the formulation)
 * @param isTypeable predicate: record -> boolean (contributes to the denominator)
 * @returns { covered, typeable, total, untypeable, percent, ci }
 */
export function coverageOf(items, isCovered, isTypeable) {
  let covered = 0;
  let typeable = 0;
  items.forEach(item => {
    if (!isTypeable(item)) return;
    typeable += 1;
    if (isCovered(item)) covered += 1;
  });
  return {
    covered,
    typeable,
    total: items.length,
    untypeable: items.length - typeable,
    percent: typeable ? (covered / typeable) * 100 : 0,
    ci: wilsonCI(covered, typeable),
  };
}

/**
 * Resistance prevalence within a group of genomes, for one drug column rule.
 * `isResistant` is supplied by the caller because the rules differ per organism.
 */
export function resistanceIn(items, isResistant) {
  const total = items.length;
  if (!total) return { resistant: 0, total: 0, percent: 0, ci: { lower: 0, upper: 0 } };
  const resistant = items.filter(isResistant).length;
  return { resistant, total, percent: (resistant / total) * 100, ci: wilsonCI(resistant, total) };
}

/** Format a percentage with its CI for display: "83.9% (82.1–85.6)". */
export function formatPercentCI(percent, ci, digits = 1) {
  return `${percent.toFixed(digits)}% (${ci.lower.toFixed(digits)}–${ci.upper.toFixed(digits)})`;
}
