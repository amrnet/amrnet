// Per-genome resistance helpers shared across Co-occurrence and ATB
// Correlation plots. Both compute "%R per class/group" from raw genome data
// using the same organism-specific resistance rules used elsewhere in
// AMRnet, so the answer they give matches what the rest of the dashboard
// sees.

import {
  ALWAYS_MDR_DRUG,
  drugRulesKP,
  drugRulesNG,
  drugRulesSA,
  drugRulesSP,
  drugRulesST,
  MDR_CLASS_THRESHOLD,
  MDR_DRUG_CLASSES,
  XDR_SPARED_CATEGORIES,
  statKeysECOLI,
} from './drugClassesRules';
import { countQuinoloneMarkers } from './quinoloneMarkers';

// Two different reasons a key is withheld, which the old single list conflated.
//
// COMPOUND_FLAGS are not drugs at all — they are summary verdicts over several
// drugs (MDR, XDR) or over the absence of any (Pansusceptible, Susceptible), or
// a lineage (H58). Nothing can ever ask for them as a drug.
export const COMPOUND_FLAGS = ['MDR', 'XDR', 'Pansusceptible', 'Susceptible', 'Susceptible to cat I/II drugs', 'H58'];

// NESTED_DRUG_KEYS are real, computable resistance calls that sit inside
// another key: 'Ciprofloxacin R' is a subset of 'Ciprofloxacin NS', and
// 'Trimethoprim-sulfamethoxazole' of 'Trimethoprim'. A pairwise co-occurrence
// matrix must not show them, because a nested pair co-occurs by definition and
// would read as a finding. A per-class %R plot, on the other hand, needs them:
// for E. coli the WHO fluoroquinolone class maps onto 'Ciprofloxacin NS' and
// nothing else, so withholding it does not produce a cautious blank — it
// produces a confident 0% for every country, which is what the reviewer saw.
// Callers opt in with { includeNested: true }.
export const NESTED_DRUG_KEYS = [
  'Ciprofloxacin NS',
  'Ciprofloxacin R',
  'Trimethoprim-sulfamethoxazole',
  'Trimethoprim-Sulfamethoxazole',
];

// Kept as the union, under its original name, because the co-occurrence plot
// wants exactly this set.
export const RESISTANCE_EXCLUSIONS = [...COMPOUND_FLAGS, ...NESTED_DRUG_KEYS];

/**
 * Determine which drugs a single genome is resistant to.
 * Returns a Set of drug names matching the keys used in the organism's
 * drug-rules mapping (drugRulesST/KP/NG/SA/SP or statKeysECOLI).
 *
 * @param {object} genome   one row of rawOrganismData
 * @param {string} organism AMRnet organism id
 * @param {{ includeNested?: boolean }} [options]
 *   includeNested also scores the NESTED_DRUG_KEYS (Ciprofloxacin NS/R,
 *   Trimethoprim-sulfamethoxazole). Leave it off for anything that compares
 *   drugs against each other; turn it on for a per-drug or per-class rate.
 */
export function getResistantDrugs(genome, organism, { includeNested = false } = {}) {
  const resistant = new Set();
  const withheld = includeNested ? COMPOUND_FLAGS : RESISTANCE_EXCLUSIONS;

  if (organism === 'styphi') {
    drugRulesST.forEach(rule => {
      if (withheld.includes(rule.key)) return;
      if (rule.values.some(v => genome[rule.columnID]?.toString() === v.toString())) {
        resistant.add(rule.key);
      }
    });
  } else if (organism === 'kpneumo') {
    drugRulesKP.forEach(rule => {
      if (withheld.includes(rule.key)) return;
      const hasResistance = rule.columnIDs.some(id => genome[id] && genome[id] !== '-' && genome[id] !== 'ND');
      if ('every' in rule) {
        const allPresent = rule.columnIDs.every(id => genome[id] && genome[id] !== '-' && genome[id] !== 'ND');
        if (allPresent) resistant.add(rule.key);
      } else if (hasResistance) {
        resistant.add(rule.key);
      }
    });
  } else if (organism === 'ngono') {
    drugRulesNG.forEach(rule => {
      if (withheld.includes(rule.key)) return;
      if (Array.isArray(rule.columnID)) {
        if (rule.values.some(v => rule.columnID.some(col => genome[col]?.toString() === v.toString()))) {
          resistant.add(rule.key);
        }
      } else if (rule.values.some(v => genome[rule.columnID]?.toString() === v.toString())) {
        resistant.add(rule.key);
      }
    });
  } else if (['senterica', 'sentericaints', 'ecoli', 'decoli', 'shige'].includes(organism)) {
    statKeysECOLI.forEach(drug => {
      if (withheld.includes(drug.name) || !drug.resistanceView) return;
      // The Ciprofloxacin categories are marked `computed`: they are not a
      // gene-presence test but a count of quinolone determinants in the
      // Quinolone cell, the same threshold getECOLIDrugClassData applies.
      // Without this branch they were simply skipped, which is how the
      // fluoroquinolone class came to read 0% everywhere.
      if (drug.computed) {
        if (!includeNested) return;
        const markers = countQuinoloneMarkers(genome['Quinolone'], organism);
        if (drug.name === 'Ciprofloxacin NS' && markers >= 1) resistant.add(drug.name);
        else if (drug.name === 'Ciprofloxacin R' && markers >= 2) resistant.add(drug.name);
        else if (drug.name === 'Ciprofloxacin' && markers >= 1) resistant.add(drug.name);
        return;
      }
      if (!drug.rules || drug.rules.length === 0) return;
      const matchRule = rule => {
        const raw = genome[rule.column];

        const isEmpty = raw == null || raw === '' || raw === '-';

        // Handle regex-based rules
        if (rule.match) {
          if (isEmpty) return false;

          const genes = String(raw)
            .split(';')
            .map(gene => gene.trim())
            .filter(Boolean);

          const regex = new RegExp(rule.match);

          return genes.some(gene => {
            // Reset lastIndex in case a global regex is ever supplied
            regex.lastIndex = 0;
            return regex.test(gene);
          });
        }

        // Handle value/presence rules
        if (rule.equal !== undefined) {
          if (rule.equal === true) {
            return isEmpty;
          }

          if (rule.equal === false) {
            if (isEmpty) return false;

            const genes = String(raw)
              .split(';')
              .map(gene => gene.trim())
              .filter(Boolean);

            // Exclude specific genes from marker counting
            if (rule.excludeGenes?.length) {
              const remainingGenes = genes.filter(gene => !rule.excludeGenes.includes(gene));

              return remainingGenes.length > 0;
            }

            return genes.length > 0;
          }
        }

        return false;
      };

      const isResistant = drug.every ? drug.rules.every(matchRule) : drug.rules.some(matchRule);
      if (isResistant) resistant.add(drug.name);
    });
  } else if (organism === 'saureus') {
    drugRulesSA.forEach(rule => {
      if (withheld.includes(rule.key) || rule.pansusceptible) return;
      if (rule.values.some(v => genome[rule.columnID]?.toString() === v.toString())) {
        resistant.add(rule.key);
      }
    });
  } else if (organism === 'strepneumo') {
    drugRulesSP.forEach(rule => {
      if (withheld.includes(rule.key) || rule.pansusceptible) return;
      if (rule.values.some(v => genome[rule.columnID]?.toString() === v.toString())) {
        resistant.add(rule.key);
      }
    });
  }

  return resistant;
}

/**
 * The drug keys getResistantDrugs() can actually emit for an organism, under
 * the same options.
 *
 * Any caller that maps its own categories onto drug names has to ask this
 * first. Scoring a key the engine will not emit does not fail loudly — it
 * counts zero resistant genomes and plots a confident 0%, which is what the
 * antibiotic-consumption plot did for Fluoroquinolones ('Ciprofloxacin NS')
 * and Sulfonamides+Trimethoprim ('Trimethoprim-Sulfamethoxazole') in every
 * country. Keys with no rules at all stay unavailable whatever the options.
 */
export function getSupportedResistanceKeys(organism, { includeNested = false } = {}) {
  const keys = new Set();
  const withheld = includeNested ? COMPOUND_FLAGS : RESISTANCE_EXCLUSIONS;
  const add = key => {
    if (key && !withheld.includes(key)) keys.add(key);
  };

  if (organism === 'styphi') {
    drugRulesST.forEach(rule => add(rule.key));
  } else if (organism === 'kpneumo') {
    drugRulesKP.forEach(rule => add(rule.key));
  } else if (organism === 'ngono') {
    drugRulesNG.forEach(rule => add(rule.key));
  } else if (['senterica', 'sentericaints', 'ecoli', 'decoli', 'shige'].includes(organism)) {
    statKeysECOLI.forEach(drug => {
      if (!drug.resistanceView) return;
      // Mirrors the computed-Ciprofloxacin branch in getResistantDrugs: these
      // are scorable, but only when the caller has opted into nested keys.
      if (drug.computed) {
        if (includeNested) add(drug.name);
        return;
      }
      if (!drug.rules || drug.rules.length === 0) return;
      add(drug.name);
    });
  } else if (organism === 'saureus') {
    drugRulesSA.forEach(rule => {
      if (rule.pansusceptible) return;
      add(rule.key);
    });
  } else if (organism === 'strepneumo') {
    drugRulesSP.forEach(rule => {
      if (rule.pansusceptible) return;
      add(rule.key);
    });
  }

  return keys;
}

/**
 * The determinants a genome carries, with PAARSNP's compound calls expanded.
 *
 * PAARSNP writes two substitutions in one gene as a single token —
 * `gyrA_S84L/S85P` — while the marker rules list substitutions one by one.
 * Compared exactly, such a token matches nothing, and the genome is dropped
 * from the determinant composition view even though both of its substitutions
 * are ones the rules know. Measured on the published collections: 6,827
 * S. aureus variant occurrences and 63 S. pneumoniae ones, led by
 * `gyrA_S84L/S85P` (1,855) and `grlA_S80F/E84K` (1,268). Splitting each
 * compound and re-attaching the gene name recovers both parts; checked against
 * the rules, every compound in the S. aureus data except the `dfrB_*` ones
 * expands to substitutions the rules already list.
 *
 * The original token is kept as well, so a rule that spells a compound out in
 * full still matches.
 *
 * This only affects which determinant a resistant genome is attributed to. The
 * phenotype totals come from the PAARSNP phenotype columns and are untouched.
 *
 * @param {string} value An `Acquired` or `Variants` field.
 * @returns {string[]} The determinants, compounds expanded.
 */
export function expandMarkers(value) {
  if (typeof value !== 'string' || value === '') return [];
  const out = [];
  for (const raw of value.split(',')) {
    const token = raw.trim();
    if (token === '') continue;
    out.push(token);
    if (!token.includes('/')) continue;
    const match = /^([A-Za-z0-9]+)_(.+)$/.exec(token);
    if (!match) continue;
    const [, gene, rest] = match;
    for (const part of rest.split('/')) {
      const piece = part.trim();
      if (piece === '') continue;
      // A part that already names its own gene is left alone; the rest take the
      // gene from the front of the compound.
      out.push(piece.includes('_') ? piece : `${gene}_${piece}`);
    }
  }
  return out;
}

/**
 * The drug classes a genome is resistant to, for the organisms whose MDR is a
 * class count (S. aureus, S. pneumoniae).
 *
 * Built on getResistantDrugs rather than on the phenotype columns directly, so
 * MDR agrees by construction with the per-drug numbers the rest of the
 * dashboard shows: change a drug's rule and this follows. 'MDR' itself is in
 * COMPOUND_FLAGS, so getResistantDrugs withholds it and there is no recursion.
 *
 * @param {object} genome   one row of rawOrganismData
 * @param {string} organism AMRnet organism id
 * @returns {Set<string>} the class names, empty for organisms with no map
 */
export function resistantDrugClasses(genome, organism) {
  const classes = MDR_DRUG_CLASSES[organism];
  if (!classes) return new Set();
  const found = new Set();
  // includeNested is required, not incidental: for the E. coli family the
  // fluoroquinolone category exists only as 'Ciprofloxacin NS'/'Ciprofloxacin R',
  // both NESTED_DRUG_KEYS, so without it a ciprofloxacin-resistant genome would
  // contribute no category at all. It cannot let MDR or XDR back in, because
  // those are COMPOUND_FLAGS, which stay withheld either way. Nesting causes no
  // double count here: the two Ciprofloxacin thresholds name one category, as
  // Trimethoprim and Trimethoprim-sulfamethoxazole name one between them, and
  // the Set collapses each pair.
  for (const drug of getResistantDrugs(genome, organism, { includeNested: true })) {
    const klass = classes[drug];
    if (klass) found.add(klass);
  }
  return found;
}

/**
 * How many categories the organism can be scored against at all — the
 * denominator Magiorakos' XDR is defined over. Derived from the map, so adding
 * a drug in a new category moves the XDR bar with it.
 */
export function scorableDrugClassCount(organism) {
  const classes = MDR_DRUG_CLASSES[organism];
  if (!classes) return 0;
  const scorable = getSupportedResistanceKeys(organism, { includeNested: true });
  const found = new Set();
  for (const key of scorable) {
    if (classes[key]) found.add(classes[key]);
  }
  return found.size;
}

/**
 * MDR as the March 2026 review defined it: resistant to three or more drug
 * classes. Only S. aureus and S. pneumoniae use this; every other organism
 * either has its own published definition (S. Typhi, N. gonorrhoeae) or none
 * agreed yet, and returns false here rather than inventing one.
 */
export function isMDRByClassCount(genome, organism) {
  const classes = MDR_DRUG_CLASSES[organism];
  if (!classes) return false;
  const drugs = getResistantDrugs(genome, organism, { includeNested: true });

  // Magiorakos criterion (i), S. aureus only: an MRSA is MDR by virtue of being
  // an MRSA, whatever its category count. Deliberately not applied to XDR,
  // which the paper leaves as the plain category rule.
  const always = ALWAYS_MDR_DRUG[organism];
  if (always && drugs.has(always)) return true;

  const found = new Set();
  for (const drug of drugs) {
    if (classes[drug]) found.add(classes[drug]);
  }
  return found.size >= MDR_CLASS_THRESHOLD;
}

/**
 * XDR: non-susceptible to at least one agent in all but XDR_SPARED_CATEGORIES
 * of the categories. Scored over the categories AMRnet has determinants for,
 * so this is the literature's "possible XDR" rather than the full-panel call.
 * Returns false when there are too few categories for the definition to mean
 * anything — with three or fewer, "all but two" would collapse into MDR.
 */
export function isXDRByClassCount(genome, organism) {
  const total = scorableDrugClassCount(organism);
  if (total <= MDR_CLASS_THRESHOLD) return false;
  return resistantDrugClasses(genome, organism).size >= total - XDR_SPARED_CATEGORIES;
}

/**
 * Drugs the organism scores that the class map does not place.
 *
 * A drug missing from the map counts towards no class, so it would quietly
 * lower every genome's class count. This is the guard: it should be empty, and
 * a test asserts that. It takes the scorable keys from the engine itself, so
 * adding a drug to drugRulesSA without classing it shows up here.
 */
export function unclassedMDRDrugs(organism) {
  const classes = MDR_DRUG_CLASSES[organism];
  if (!classes) return [];
  return [...getSupportedResistanceKeys(organism)].filter(key => !classes[key]);
}
