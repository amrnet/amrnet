import {
  drugClassesRulesNG,
  drugRulesNG,
  drugRulesSA,
  drugRulesSP,
  drugRulesST,
  statKeysECOLI,
  statKeysSalmonella,
  statKeysShige,
  statKeysKP,
  statKeysKPOnlyMarkers,
} from './drugClassesRules';

// List of Salmonella drugs
export const drugsST = [
  'Ampicillin/Amoxicillin',
  'Azithromycin',
  'Ceftriaxone',
  'Chloramphenicol',
  'Ciprofloxacin NS',
  'Ciprofloxacin R',
  'Sulfonamides',
  'Tetracycline',
  'Trimethoprim',
  'Trimethoprim-sulfamethoxazole',
  'MDR',
  'XDR',
  'Pansusceptible',
];

export const drugsSTLegendsOnly = [
  'Ampicillin/Amoxicillin',
  'Azithromycin',
  'Ceftriaxone',
  'Chloramphenicol',
  'Ciprofloxacin (non-susceptible)',
  'Ciprofloxacin (resistant)',
  'Sulfonamides',
  'Tetracycline',
  'Trimethoprim',
  'Trimethoprim-sulfamethoxazole',
  'Multidrug resistant (MDR)',
  'Extensively drug resistant (XDR)',
  'Pansusceptible',
];

export const defaultDrugsForDrugResistanceGraphST = [
  'Azithromycin',
  'Ceftriaxone',
  'Ciprofloxacin NS',
  'Ciprofloxacin R',
  'Trimethoprim-sulfamethoxazole',
  'MDR',
  'XDR',
  'Pansusceptible',
];

export const drugsNG = [
  'Azithromycin',
  'Benzylpenicillin',
  'Cefixime',
  'Ceftriaxone',
  'Ciprofloxacin',
  'Spectinomycin',
  'Sulfonamides',
  'Tetracycline',
];

export const defaultDrugsForDrugResistanceGraphNG = [
  'Azithromycin',
  'Benzylpenicillin',
  'Cefixime',
  'Ceftriaxone',
  'Ciprofloxacin',
  'Spectinomycin',
  'MDR',
  'XDR',
  'Susceptible to cat I/II drugs',
];

// List of Klebsiella drugs
export const drugsKP = statKeysKP.map(x => x.name);
// Entries a marker view must not offer, because they have no determinants of
// their own: Pansusceptible is the absence of resistance, and MDR/XDR are
// counts of resistant categories. Picking one asks for the markers behind
// something that has none. See markersDrugsSA/markersDrugsSP for the same rule
// applied to the S. aureus and S. pneumoniae lists.
export const WITHOUT_OWN_MARKERS = ['Pansusceptible', 'MDR', 'XDR'];

// Organisms whose 'AMR marker by ...' views drop the entries above from
// their own option lists as well. The marker lists built below already
// exclude them, but three plots build their rows straight from
// statKeys[organism] filtered on `resistanceView`, which lets them back in.
// Scoped to the two organisms raised in the December review rather than
// applied to every organism: N. gonorrhoeae deliberately inserts MDR and
// XDR into those rows, and the prevalence views want them everywhere.
export const MARKER_VIEWS_WITHOUT_SUMMARY = ['shige', 'sentericaints'];

/**
 * Drugs kept out of the selectors, per organism.
 *
 * Empty, and kept for the next organism that needs it. It held four S. aureus
 * drugs — Moxifloxacin, Vancomycin, Linezolid and Daptomycin — hidden because
 * they are close to flat in the current data. Natacha's December 2026 review
 * puts all four in the default selection instead (see
 * defaultDrugsForDrugResistanceGraphSA), which is the opposite call, so the
 * entry has gone. They stay near-flat: of the genomes on the dashboard,
 * Moxifloxacin had 0 resistant, Vancomycin 14, Linezolid 73 and Daptomycin 100.
 * Showing them is now the point — these are the drugs that should still work.
 */
export const HIDDEN_DRUGS = {};

/**
 * Whether a drug is hidden for an organism.
 *
 * @param {string} organism AMRnet organism key.
 * @param {string} name The drug name as the lists spell it.
 * @returns {boolean} True when it should not be offered.
 */
export function isHiddenDrug(organism, name) {
  return Boolean(HIDDEN_DRUGS[organism]?.includes(name));
}

/**
 * Per-organism display names for a drug entry.
 *
 * A few entries are stored under one name and read under another, and only
 * for some organisms. For non-typhoidal Salmonella the ESBL category is
 * reported as ceftriaxone, because that is the drug the category speaks to
 * and the name the curators use; the stored column stays `ESBL`, so renaming
 * the rule was not an option — `drugsECOLI` derives from the same list and
 * feeds the trends plot for E. coli, diarrhoeagenic E. coli and Shigella,
 * which would have been relabelled too, and the line colour would have moved
 * with the name.
 *
 * Keyed by the stored name. Anything absent is displayed as it is stored.
 */
const ORGANISM_DRUG_LABELS = {
  senterica: { ESBL: 'Ceftriaxone' },
  sentericaints: { ESBL: 'Ceftriaxone' },
};

/**
 * The display name for a stored drug name, or null when there is no override.
 *
 * Returns null rather than the input so a call site can keep its own acronym
 * handling as the fallback: `organismDrugLabel(organism, x) ?? <existing>`.
 *
 * @param {string} organism AMRnet organism key.
 * @param {string} name The stored drug name.
 * @returns {string|null} The display name, or null.
 */
export function organismDrugLabel(organism, name) {
  return ORGANISM_DRUG_LABELS[organism]?.[name] ?? null;
}

/**
 * The stored drug name behind a display name, or null when there is none.
 *
 * The inverse of organismDrugLabel, for the call sites that read a label back
 * off the chart — a tooltip or a click — and need the column it came from.
 *
 * @param {string} organism AMRnet organism key.
 * @param {string} label The display name.
 * @returns {string|null} The stored name, or null.
 */
export function organismDrugName(organism, label) {
  const overrides = ORGANISM_DRUG_LABELS[organism];
  if (!overrides) return null;
  const hit = Object.entries(overrides).find(([, shown]) => shown === label);
  return hit ? hit[0] : null;
}

/**
 * The drug the map's 'Resistance prevalence' view opens on, per organism.
 *
 * Lives here because two places need the same answer: the map's own effect,
 * which applies it when the organism or the view changes, and the Reset
 * button, which used to set the view back to 'Resistance prevalence' without
 * saying which drug — so a reset that did not also change the view left the
 * selector empty and the map blank.
 *
 * @param {string} organism AMRnet organism key.
 * @returns {string[]} One drug name, as the selector spells it.
 */
export function defaultPrevalenceDrugsFor(organism) {
  switch (organism) {
    case 'kpneumo':
      return ['Carbapenems'];
    case 'styphi':
      return ['CipR'];
    // Diarrhoeagenic E. coli opens on CipR (two or more quinolone markers)
    // per the December review. The rest of the family opens on CipNS (one or
    // more), which lights up every country carrying any mechanism.
    case 'decoli':
      return ['Ciprofloxacin R'];
    case 'ecoli':
    case 'shige':
    case 'senterica':
    case 'sentericaints':
      return ['Ciprofloxacin NS'];
    case 'strepneumo':
      return ['Erythromycin'];
    case 'saureus':
      return ['Methicillin'];
    default:
      return ['Ciprofloxacin'];
  }
}
export const markersDrugsKP = [
  ...drugsKP.filter(x => !WITHOUT_OWN_MARKERS.includes(x)),
  ...statKeysKPOnlyMarkers.map(x => x.name),
].sort();
// drugRulesST keys its entries `key`, not `name`, so the previous
// `.map(x => x.name)` here produced a list of thirteen undefineds. Nothing
// imports this, so it was invisible. Brought in line with the lists above:
// keyed off `key`, and without the entries that have no determinants.
export const markersDrugsST = drugRulesST
  .filter(r => !WITHOUT_OWN_MARKERS.includes(r.key))
  .map(x => x.key)
  .sort();
export const markersDrugsSH = statKeysECOLI.map(x => x.name).filter(x => !WITHOUT_OWN_MARKERS.includes(x));
export const markersDrugsINTS = statKeysECOLI.map(x => x.name).filter(x => !WITHOUT_OWN_MARKERS.includes(x));

// List of Salmonella Typhi drug classes
export const drugClassesST = [
  'Ampicillin/Amoxicillin',
  'Azithromycin',
  'Ceftriaxone',
  'Chloramphenicol',
  'Ciprofloxacin',
  // 'XDR',
  // 'MDR',
  'Sulfonamides',
  'Tetracycline',
  'Trimethoprim',
  // 'Trimethoprim-sulfamethoxazole',
  // 'Pansusceptible',
];

// List of NG drug classes
export const drugClassesNG = Object.keys(drugClassesRulesNG).sort();

// S. aureus drug list
export const drugsSA = drugRulesSA.map(x => x.key).filter(key => !isHiddenDrug('saureus', key));

// The default selection Natacha gave in the December 2026 review, in her order.
// Methicillin first as the standard surveillance indicator (58.12% resistant),
// then the last-resort and topical agents, then the susceptibility line.
//
// Four of these are near-flat in the current data — Moxifloxacin has 0
// resistant genomes, Vancomycin 14, Linezolid 73, Daptomycin 100 — and that is
// deliberate: they are the agents that should still work, so a flat line at
// zero is the finding. The heavily resistant drugs she put in the optional set
// (Penicillin 85.96%, Erythromycin 43.92%, Ciprofloxacin 35.16%) stay one
// click away in the selector rather than on by default.
export const defaultDrugsForDrugResistanceGraphSA = [
  'Methicillin',
  'Daptomycin',
  'Fusidic Acid',
  'Linezolid',
  'Moxifloxacin',
  'Mupirocin',
  'Vancomycin',
  'Pansusceptible',
];

// S. pneumoniae drug list
export const drugsSP = drugRulesSP.map(x => x.key);

// The 'Resistance marker' views ask which determinants sit behind a drug, so
// they must not offer an entry that has no determinants of its own.
// Pansusceptible is the absence of resistance, and MDR is a count of resistant
// classes; picking either one asks for the markers of something that has none.
// Derived from the rules rather than a name list, so a computed rule added
// later is excluded here too. `drugsSA`/`drugsSP` keep both, because
// DrugResistanceGraph plots them as their own series.
// Mirrors markersDrugsKP/markersDrugsSH/markersDrugsINTS, which drop
// Pansusceptible for the same reason.
const hasOwnMarkers = rule => !rule.pansusceptible && !rule.computed;
export const markersDrugsSA = drugRulesSA
  .filter(hasOwnMarkers)
  .map(x => x.key)
  .filter(key => !isHiddenDrug('saureus', key));
export const markersDrugsSP = drugRulesSP.filter(hasOwnMarkers).map(x => x.key);

// Per review, the S. pneumoniae AMR trends plot opens on Erythromycin. Keep
// this a single drug: `drugsSP` includes Pansusceptible, which DrugResistanceGraph
// plots as its own series, so defaulting to the whole list opens the plot on
// seven drugs plus a susceptibility line. Dashboard.js carries the same note.
export const defaultDrugsForDrugResistanceGraphSP = ['Erythromycin'];

export const drugAcronyms = {
  'Ampicillin/Amoxicillin': 'AMP/AMX',
  Ampicillin: 'AMP',
  Azithromycin: 'AZM',
  ESBL: 'ESBL',
  Ceftriaxone: 'CRO',
  Chloramphenicol: 'CHL',
  Sulfonamides: 'SUL',
  Sulfonamide: 'SUL',
  Tetracycline: 'TET',
  Trimethoprim: 'TMP',
  'Trimethoprim-sulfamethoxazole': 'SXT',
  'Trimethoprim-Sulfamethoxazole': 'SXT',
  Colistin: 'COL',
  Fosfomycin: 'FOS',
  Aminoglycosides: 'AGLY',
  Fluoroquinolones: 'FLQ',
  // 'β-lactamase inhibitors': 'β-lactamase inhibitors',
  // Phenicols: 'PHE',
  Tigecycline: 'TGC',
  '3rd gen cephalosporins (3GCs)': '3GCs',
  Sulfamethoxazole: 'SMX',
  Gentamicin: 'GEN',
  Cefixime: 'CFM',
  Ciprofloxacin: 'CIP',
  Benzylpenicillin: 'PEN',
  Spectinomycin: 'SPT',
  Pansusceptible: 'PAN',
  Macrolides: 'MLS',
  Tobramycin: 'TOB',
  Kanamycin: 'KAN',
  Methicillin: 'MET',
  Vancomycin: 'VAN',
  Clindamycin: 'CLI',
  Erythromycin: 'ERY',
  Mupirocin: 'MUP',
  Linezolid: 'LNZ',
  Daptomycin: 'DAP',
  Rifampicin: 'RIF',
  Moxifloxacin: 'MFX',
  Teicoplanin: 'TEC',
  'Fusidic Acid': 'FUS',
  Fluoroquinolone: 'FLQ',
  'Susceptible to cat I/II drugs': 'SUS',
  Susceptible: 'SUS',
  Carbapenems: 'CARB',
  Carbapenem: 'CARB',
  Aminoglycoside: 'AGLY',
  'Beta-lactam': 'BLA',
  Quinolone: 'QNL',
  Phenicol: 'PHE',
  Macrolide: 'MLS',
  // Bleomycin, Lincosamide, Rifamycin, Streptothricin removed from the
  // dashboard (commit d98a4afc) per docs/pathogen.rst AMR definitions.
  'Ciprofloxacin R': 'CipR',
  CipNS: 'CipNS',
  CipR: 'CipR',
  'QRDR mutations': 'QRDR',
  MDR: 'MDR',
  XDR: 'XDR',
  PDR: 'PDR',
  Amikacin: 'AMI',
  'Co-Trimoxazole': 'SXT',
  Penicillin: 'PEN',
};

export const drugAcronymsOpposite = {
  CIP: 'Ciprofloxacin',
  AZM: 'Azithromycin',
  // ESBL: 'Extended-Spectrum Beta-Lactamase',
  CipNS: 'Ciprofloxacin (non-susceptible)',
  CipR: 'Ciprofloxacin (resistant)',
  QRDR: 'QRDR mutations',
  MDR: 'Multidrug resistant (MDR)',
  XDR: 'Extensively drug resistant (XDR)',
  PDR: 'Pan-drug resistant (PDR)',
  SUS: 'Susceptible to cat I/II drugs',
};

export const drugAcronymsOpposite2 = {
  CIP: 'Ciprofloxacin',
  AZM: 'Azithromycin',
  // ESBL: 'Extended-Spectrum Beta-Lactamase',
  CipNS: 'Ciprofloxacin (non-susceptible)',
  CipR: 'Ciprofloxacin (resistant)',
  MDR: 'Multidrug resistant (MDR)',
  XDR: 'Extensively drug resistant (XDR)',
};

export const ciproAcronyms = {
  Ciprofloxacin: 'Ciprofloxacin',
  'Ciprofloxacin NS': 'Ciprofloxacin (non-susceptible)',
  'Ciprofloxacin R': 'Ciprofloxacin (resistant)',
};

// export const drugsINTS = [...drugRulesINTS.map(x => x.key), 'CipNS', 'CipR', 'QRDR mutations', 'MDR', 'XDR', 'PDR'];
export const drugsECOLI = statKeysECOLI.map(x => x.name);

// Shigella is the shared drug list plus its own computed 'XDR' category
// agreed at the 7 Dec 2026 meeting, and without MDR. Kept separate so E. coli
// and diarrhoeagenic E. coli, which the XDR definition was not agreed for, do
// not pick it up.
export const drugsShige = statKeysShige.map(x => x.name);

// Non-typhoidal and invasive non-typhoidal Salmonella: the drugs without MDR,
// which Magiorakos excludes these genera from. See ECOLI_MDR_RULE in
// util/drugClassesRules.js.
export const drugsSalmonella = statKeysSalmonella.map(x => x.name);

/**
 * The drug list for an organism in the E. coli family.
 *
 * The five used to share `drugsECOLI` outright. They no longer do: E. coli and
 * diarrhoeagenic E. coli report MDR, Shigella reports its own XDR instead, and
 * the two Salmonella dashboards report neither. Call sites that switch on the
 * organism should resolve through here rather than naming drugsECOLI, or a
 * Salmonella selector offers an MDR option nothing scores.
 *
 * @param {string} organism AMRnet organism key.
 * @returns {string[]} The drug names, as the selectors spell them.
 */
export function drugsForOrganism(organism) {
  switch (organism) {
    case 'shige':
      return drugsShige;
    case 'senterica':
    case 'sentericaints':
      return drugsSalmonella;
    default:
      return drugsECOLI;
  }
}
// export const drugsINTSLegendsOnly = [
//   ...drugRulesINTS.map(x => x.legends || x.key),
//   // 'Ciprofloxacin (non-susceptible)',
//   // 'Ciprofloxacin (resistant)',
//   // 'QRDR mutations',
//   // 'Multidrug resistant (MDR)',
//   // 'Extensively drug resistant (XDR)',
//   // 'Pan-drug resistant (PDR)',
// ].sort((a, b) => a.localeCompare(b));
export const drugsNGLegendsOnly = drugRulesNG.map(x => x.legends || x.key);
export const drugsKlebLegendsOnly = drugsKP.map(x => x.key).sort((a, b) => a.localeCompare(b));
//export const drugsSTLegendsOnly = drugsSTLegendsOnlyOk.map((x) => x.legends || x.key);

export function getDrugClasses(organism) {
  switch (organism) {
    case 'styphi':
      return drugClassesST;
    case 'kpneumo':
      return markersDrugsKP;
    case 'ngono':
      return drugClassesNG;
    case 'shige':
      return drugsShige.filter(x => x !== 'Pansusceptible');
    case 'senterica':
    case 'sentericaints':
      return drugsSalmonella.filter(x => x !== 'Pansusceptible');
    case 'saureus':
      return drugsSA;
    case 'strepneumo':
      return drugsSP;
    default:
      return drugsECOLI.filter(x => x !== 'Pansusceptible');
  }
}

export function ngonoSusceptibleRule(name, organism) {
  return (name === 'Susceptible' || name === 'Pansusceptible') && organism === 'ngono'
    ? 'Susceptible to cat I/II drugs'
    : null;
}
