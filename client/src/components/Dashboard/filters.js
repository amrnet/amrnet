/**
 * @fileoverview Data filtering and processing utilities for AMRnet Dashboard
 *
 * This module contains functions for filtering, processing, and transforming
 * genomic antimicrobial resistance data for visualization purposes.
 *
 * Key functionalities:
 * - Data filtering by dataset, time range, geography, and lineages
 * - Map data generation for geographic visualization
 * - Temporal data aggregation for trend analysis
 * - Genotype and drug resistance data processing
 * - Convergence analysis for K. pneumoniae
 *
 * @author AMRnet Team
 * @version 1.1.0
 */

import { getCountryDisplayName } from '../../../../shared/countryNames.js';
import { generatePalleteForGenotypes } from '../../util/colorHelper';
import { variableGraphOptions, variableGraphOptionsNG } from '../../util/convergenceVariablesOptions';
import {
  drugClassesRulesNG,
  drugClassesRulesST,
  drugRulesKP,
  drugRulesKPOnlyMarkers,
  drugRulesMDRXDR_NG,
  drugRulesNG,
  drugRulesSA,
  drugRulesSP,
  drugRulesST,
  markerRulesSA,
  markerRulesSP,
  MDR_DRUG_CLASSES,
  SHIGE_XDR,
  statKeys,
  statKeysForOrganism,
  statKeysKP,
  statKeysKPOnlyMarkers,
} from '../../util/drugClassesRules';
import { drugsSP, markersDrugsKP, markersDrugsSH } from '../../util/drugs';
import { countQuinoloneMarkers, extractQuinoloneMarkers } from '../../util/quinoloneMarkers';
import { expandMarkers, isMDRByClassCount, isXDRByClassCount } from '../../util/resistance';
import { amrLikeOrganisms } from '../../util/organismsCards';

/**
 * Process large arrays in chunks with async yields to prevent UI freezing
 * @param {Array} array - Array to process
 * @param {Function} processor - Function to process each chunk
 * @param {number} chunkSize - Size of each chunk (default 500)
 * @returns {Promise<Array>} - Results from all chunks
 */
// The Ciprofloxacin mechanism matcher lives in util/quinoloneMarkers.js so
// filters.js, util/resistance.js and StratifiedResistanceGraph all score a
// genome the same way. See that file for the rule and why it is organism-aware.

/**
 * Evaluate a single statKeysECOLI rule against a record.
 *
 * Rule types:
 *   { column, value, equal: true }   → exact match (empty cell treated as '-')
 *   { column, value, equal: false }  → cell has any non-empty content other than value
 *   { column, match: '<regex>' }     → cell contains ≥1 gene whose name matches regex
 *                                      (splits on ';', trims each entry)
 *
 * Returns true/false. Returns false for 'ND' cells.
 */
function evaluateECOLIRule(item, rule) {
  const raw = item[rule.column];
  if (raw === 'ND') return false;

  // Pattern-match rule: split cell into genes and test each
  if (rule.match) {
    if (raw == null || raw === '' || raw === '-') return false;
    const re = new RegExp(rule.match);
    return String(raw)
      .split(';')
      .map(s => s.trim())
      .some(gene => gene && re.test(gene));
  }

  // Value-comparison rule
  const isEmpty = raw == null || raw === '' || raw === '-';

  // Optional `excludeGenes` list lets us ignore known wildtype SNPs
  // (e.g. glpT_E448K for Fosfomycin) that AMRfinderplus reports but which
  // do not confer resistance.
  if (rule.equal) {
    // Susceptible: cell is empty OR contains only excluded (wildtype) markers.
    if (isEmpty) return true;
    if (!rule.excludeGenes?.length) return false;
    const excluded = new Set(rule.excludeGenes);
    return String(raw)
      .split(';')
      .map(s => s.trim())
      .every(gene => !gene || excluded.has(gene));
  }

  // rule.equal === false: resistant if ≥1 non-excluded marker is present.
  if (isEmpty) return false;
  if (!rule.excludeGenes?.length) return true;
  const excluded = new Set(rule.excludeGenes);
  return String(raw)
    .split(';')
    .map(s => s.trim())
    .some(gene => gene && !excluded.has(gene));
}

/**
 * Shigella 'XDR': non-susceptible to an extended-spectrum
 * cephalosporin AND a fluoroquinolone AND a macrolide, all three required.
 *
 * Each component reuses the definition already in statKeys rather than
 * restating it, so the category cannot drift away from the drugs it is built
 * from: ESBL (which includes carbapenemases, since those also remove the
 * 3GCs), the CipR threshold of >=2 quinolone determinants, and the macrolide
 * markers mph(A) / acrB_R717. See SHIGE_XDR in
 * drugClassesRules.js for the provenance of the definition.
 */
function isShigellaXDR(item, organism) {
  const list = statKeysForOrganism(organism);
  const esbl = list.find(d => d.name === 'ESBL');
  const macrolide = list.find(d => d.name === 'Macrolide');
  if (!esbl || !macrolide) return false;
  return (
    drugMatchesRules(item, esbl) &&
    countQuinoloneMarkers(item['Quinolone'], organism) >= 2 &&
    drugMatchesRules(item, macrolide)
  );
}

/**
 * Evaluate all rules for a statKeysECOLI drug entry.
 * drug.every: true → AND   drug.every: false → OR
 */
function drugMatchesRules(item, drug) {
  if (!drug || !Array.isArray(drug.rules) || drug.rules.length === 0) return false;
  const results = drug.rules.map(r => evaluateECOLIRule(item, r));
  return drug.every ? results.every(Boolean) : results.some(Boolean);
}

async function processInChunks(array, processor, chunkSize = 500) {
  const results = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    const chunk = array.slice(i, i + chunkSize);
    results.push(...processor(chunk));
    // Yield to browser to allow UI updates
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  return results;
}

/**
 * Filter organism data based on multiple criteria
 *
 * This function applies filtering based on dataset, time range, geographic location,
 * and organism-specific lineages. It returns filtered data along with summary statistics.
 *
 * @param {Object} params - Filter parameters
 * @param {Array} params.data - Raw organism data to filter
 * @param {string} [params.dataset='All'] - Dataset filter (All, community, travel)
 * @param {string} [params.datasetKP='All'] - K. pneumoniae specific dataset filter
 * @param {string} params.actualTimeInitial - Start year for temporal filtering
 * @param {string} params.actualTimeFinal - End year for temporal filtering
 * @param {string} params.organism - Organism identifier
 * @param {string} params.actualCountry - Country filter
 * @param {string} params.actualRegion - Economic region filter
 * @param {Object} params.economicRegions - Economic regions mapping
 * @param {Array} params.selectedLineages - Selected lineages for filtering
 * @returns {Object} Filtered data with statistics
 */
export function filterData({
  data,
  dataset,
  datasetKP,
  datasetSA = 'All',
  actualTimeInitial,
  actualTimeFinal,
  organism,
  actualCountry,
  actualRegion,
  economicRegions,
  selectedLineages,
}) {
  const checkDataset = item => dataset === 'All' || item.TRAVEL === dataset.toLowerCase();
  const checkDatasetKP = item => {
    if (datasetKP === 'All') return true;

    const columnID = statKeysKP.find(x => x.name === datasetKP).column;
    if (Array.isArray(columnID)) return columnID.some(x => item[x] !== '-');
    return item[columnID] !== '-';
  };
  // S. aureus dataset filter: 'MRSA' keeps only genomes carrying a methicillin
  // resistance gene — mecA or mecC (listed in the comma-separated `Acquired`
  // field), per the MRSA definition. Inert for other organisms.
  const checkDatasetSA = item => {
    if (datasetSA === 'All' || organism !== 'saureus') return true;
    if (datasetSA === 'MRSA') return typeof item.Acquired === 'string' && /(^|,)\s*mec[AC]\b/.test(item.Acquired);
    return true;
  };
  const checkTime = item => {
    return item.DATE >= actualTimeInitial && item.DATE <= actualTimeFinal;
  };
  const checkLineages = item => {
    if (!['sentericaints', 'decoli', 'shige'].includes(organism)) {
      return true;
    }

    // If no lineages are selected, allow all items through
    if (!selectedLineages || selectedLineages.length === 0) {
      return true;
    }

    if (['sentericaints'].includes(organism)) {
      return (selectedLineages ?? []).some(selected =>
        (item.Serotype ?? '').toLowerCase().includes(selected.toLowerCase()),
      );
    }

    // Guarded: a Shigella genome identified by its species carries no
    // Pathovar, and an unguarded toLowerCase() here threw, which took the
    // whole filter down and left every plot showing ALL.
    return (selectedLineages ?? []).some(selected =>
      (item.Pathovar ?? '').toLowerCase().includes(selected.toLowerCase()),
    );
  };

  let genomesCount,
    genotypesCount = 0;
  let listPMID = [];

  // Filter
  const newData = data.filter(
    x => checkDataset(x) && checkDatasetKP(x) && checkDatasetSA(x) && checkTime(x) && checkLineages(x),
  );

  // Set genotypes, genomes and PMID
  if (actualRegion !== 'All') {
    const countriesForFilter = actualCountry !== 'All' ? [actualCountry] : economicRegions[actualRegion];
    const countryData = newData.filter(x => countriesForFilter.includes(getCountryDisplayName(x.COUNTRY_ONLY)));
    const genotypes = [...new Set(countryData.map(x => x.GENOTYPE))];

    genomesCount = countryData.length;
    genotypesCount = genotypes.length;
    listPMID = [...new Set(countryData.map(x => x.PMID))];
  } else {
    const genotypes = [...new Set(newData.map(x => x.GENOTYPE))];
    genomesCount = newData.length;
    genotypesCount = genotypes.length;
    listPMID = [...new Set(newData.map(x => x.PMID))];
  }

  return {
    data: newData,
    genomesCount,
    genotypesCount,
    listPMID,
  };
}

/**
 * Filter data for brush interactions across different graph types
 *
 * Applies filtering based on dataset and organism type, with time range
 * filtering specific to different graph components (GD, DRT, RDT, KOT).
 *
 * @param {Object} params - Filter parameters for brush data
 * @param {Array} params.data - Raw organism data to filter
 * @param {string} params.dataset - Dataset filter
 * @param {string} params.organism - Organism identifier
 * @param {string} params.actualCountry - Country filter
 * @param {Array} params.selectedLineages - Selected lineages for filtering
 * @param {string} params.starttimeGD - Start time for genotype distribution
 * @param {string} params.endtimeGD - End time for genotype distribution
 * @param {string} params.starttimeDRT - Start time for drug resistance trends
 * @param {string} params.endtimeDRT - End time for drug resistance trends
 * @param {string} params.starttimeRDT - Start time for resistance determinants
 * @param {string} params.endtimeRDT - End time for resistance determinants
 * @param {string} params.startTimeKOT - Start time for KO trends
 * @param {string} params.endTimeKOT - End time for KO trends
 * @returns {Object} Filtered genome counts for each graph type
 */
export function filterBrushData({
  data,
  dataset,
  organism,
  actualCountry,
  selectedLineages,
  starttimeGD,
  endtimeGD,
  starttimeDRT,
  endtimeDRT,
  starttimeRDT,
  endtimeRDT,
  startTimeKOT,
  endTimeKOT,
}) {
  const filterByDataset = item => dataset === 'All' || item.TRAVEL === dataset.toLowerCase();
  const filterByTimeRange = (item, start, end) => item.DATE >= start && item.DATE <= end;
  const filterByLineages = item => {
    if (!['sentericaints', 'decoli', 'shige'].includes(organism)) {
      return true;
    }

    // If no lineages are selected, allow all items through
    if (!selectedLineages || selectedLineages.length === 0) {
      return true;
    }

    if (organism === 'sentericaints') {
      return selectedLineages.includes(item.Serotype);
    }
    return selectedLineages.includes(item.Pathovar);
  };
  // const newData = data.filter((x) => filterByDataset(x) && filterByTimeRange(x) && filterByLineages(x));
  const filterData = (start, end) =>
    data.filter(x => filterByDataset(x) && filterByTimeRange(x, start, end) && filterByLineages(x));

  let newDataGD = filterData(starttimeGD, endtimeGD);
  let newDataDRT = filterData(starttimeDRT, endtimeDRT);
  let newDataRDT = filterData(starttimeRDT, endtimeRDT);
  let newDataKOT = filterData(startTimeKOT, endTimeKOT);
  if (actualCountry !== 'All') {
    // const filterByCountry = newData.filter((x) => getCountryDisplayName(x.COUNTRY_ONLY) === actualCountry);
    const filterByCountry = x => getCountryDisplayName(x.COUNTRY_ONLY) === actualCountry;
    newDataGD = newDataGD.filter(filterByCountry);
    newDataDRT = newDataDRT.filter(filterByCountry);
    newDataRDT = newDataRDT.filter(filterByCountry);
    newDataKOT = newDataKOT.filter(filterByCountry);
  }

  return {
    genomesCountGD: newDataGD.length,
    genomesCountDRT: newDataDRT.length,
    genomesCountRDT: newDataRDT.length,
    genomesCountKOT: newDataKOT.length,
  };
}
// Canonical country names live at the repository root so the ingestion
// engine applies exactly the same mapping as the dashboard. Re-exported
// here because several components import it from this module.

export { getCountryDisplayName };

// Get specific drug count, percentage and al its types for the map component
function getMapStatsData({
  itemData,
  columnKey,
  statsKey,
  organism,
  noItems = false,
  addNames = false,
  isPan = false,
  every = false,
}) {
  const totalLength = itemData.length;
  const columnKeys = Array.isArray(columnKey) ? columnKey : [columnKey];
  const useECOLIRules = ['ecoli', 'decoli', 'shige', 'senterica', 'sentericaints'].includes(organism);
  const columnDataMap = {};
  let allDashCount = 0;
  const allDashNames = [];
  let resistantGenomeCount = 0; // direct count of genomes passing resistance check

  for (const [idx, item] of itemData.entries()) {
    // Stable per-genome identifier. The fallback MUST be deterministic for a
    // given record: the map combines multiple drugs by intersecting these name
    // sets, and getMapStatsData is called once per drug over the same itemData.
    // The previous fallback (`g${resistantGenomeCount}`) was a running counter,
    // so the same genome got a different id under each drug and the
    // intersection was meaningless — e.g. CipR + CipNS did not return CipR even
    // though CipR is a subset of CipNS. Using the array index keeps the id
    // stable across drugs.
    const name = item.Uberstrain || item.Name || item.NAME || item['Genome Name'] || String(item._id ?? `g${idx}`);

    // MDR for S. aureus / S. pneumoniae is a count of resistant drug classes,
    // so it has no column for the branches below to read. It has to be scored
    // here, before them, or the map reports zero for every country.
    if ((statsKey === 'MDR' || statsKey === 'XDR') && MDR_DRUG_CLASSES[organism]) {
      const resistant = statsKey === 'MDR' ? isMDRByClassCount(item, organism) : isXDRByClassCount(item, organism);
      if (!resistant) continue;
      resistantGenomeCount++;
      if (!columnDataMap[statsKey]) {
        columnDataMap[statsKey] = { count: 0, names: new Set() };
      }
      columnDataMap[statsKey].count += 1;
      columnDataMap[statsKey].names.add(name);
      continue;
    }

    // Special handling for ECOLI-like organisms which use rule sets instead of
    // direct column values. In those cases `statsKey` is the rule name and
    // we must evaluate the rule definitions from `statKeysECOLI`.
    // const useECOLIRules = ['ecoli', 'decoli', 'shige'].includes(organism); // Removed duplicated code and moved to top of function since it's used in multiple places

    let rawValues = [];

    if (useECOLIRules) {
      const drug = statKeysForOrganism(organism).find(d => d.name === statsKey);
      if (!drug) continue;

      // Computed drugs (Ciprofloxacin NS / Ciprofloxacin R for non-typhoidal
      // Salmonella) — evaluate via countQuinoloneMarkers against the
      // Quinolone column. Each matching record contributes a single synthetic
      // "marker" entry keyed by the drug name so the country-level count is
      // the number of records passing the threshold.
      if (drug.computed) {
        const m = countQuinoloneMarkers(item['Quinolone'], organism);
        const passes =
          (statsKey === 'Ciprofloxacin NS' && m >= 1) ||
          (statsKey === 'Ciprofloxacin R' && m >= 2) ||
          (statsKey === SHIGE_XDR && isShigellaXDR(item, organism));
        if (!passes) continue;
        resistantGenomeCount++;
        if (!columnDataMap[statsKey]) {
          columnDataMap[statsKey] = { count: 0, names: new Set() };
        }
        columnDataMap[statsKey].count += 1;
        columnDataMap[statsKey].names.add(name);
        continue;
      }

      if (!drugMatchesRules(item, drug)) continue;

      // Collect the actual column values from rules to build gene list
      rawValues = drug.rules.map(r => item[r.column]).filter(v => v && v !== '-' && v !== 'ND');
      if (rawValues.length === 0) {
        // Pansusceptible: all columns are '-', so track via allDash counters
        allDashCount += 1;
        allDashNames.push(name);
        continue;
      }
    } else if (['kpneumo'].includes(organism)) {
      rawValues = columnKeys.map(k => item[k]);
      // Multi-column drugs default to ANY column present (OR). `every: true`
      // (co-trimoxazole: needs a trimethoprim AND a sulfonamide marker) requires
      // ALL columns present instead, so it stays a subset of Trimethoprim.
      const isResistant = every ? rawValues.every(val => val !== '-') : rawValues.some(val => val !== '-');
      if (!isResistant) {
        if (isPan) {
          allDashCount += 1;
          allDashNames.push(name);
        }
        continue;
      }
    } else {
      rawValues = columnKeys.map(k => item[k]);

      // If statsKey is an array, check if ANY key is present in ANY column value
      if (Array.isArray(statsKey)) {
        const found = rawValues.some(val =>
          statsKey.some(key => {
            const strVal = val == null ? '' : String(val);
            return strVal.includes(key);
          }),
        );
        if (!found) {
          if (isPan) {
            allDashCount += 1;
            allDashNames.push(name);
          }
          continue;
        }
      } else {
        if (
          rawValues.every(val => {
            if (val === '-' || val == null) return true;
            return !String(val).includes(statsKey);
          })
        ) {
          if (isPan) {
            allDashCount += 1;
            allDashNames.push(name);
          }
          continue;
        }
      }
    }

    // Clean & collect gene values
    const cleanedGenes = removeChars(
      rawValues
        .filter(val => val !== '-')
        .join(';')
        .split(';'),
    );

    resistantGenomeCount++;

    for (const gene of cleanedGenes) {
      const key = gene || '-';

      if (!columnDataMap[key]) {
        columnDataMap[key] = { count: 0, names: new Set() };
      }

      columnDataMap[key].count += 1;
      columnDataMap[key].names.add(name);
    }
  }

  const items = Object.entries(columnDataMap).map(([name, { count, names: _names }]) => {
    const percentage = (count / totalLength) * 100;
    return { name, count, percentage: Number(percentage.toFixed(2)) };
  });

  const statsList =
    items.filter(item => {
      if (statsKey === null) return true;

      // For ECOLI-like organisms we already evaluated rules per item and
      // collected matching gene/marker keys into `items`. Don't filter
      // these items by `statsKey` (which is the rule name) — include all.
      if (useECOLIRules) return true;

      const itemName = item.name?.toString();
      const statKeyStr = statsKey?.toString();

      // For senterica/sentericaints the collected `items` are gene/marker names
      // (e.g. `cmlA1`, `floR`) and `statsKey` is a class key (e.g. 'CHLORAMPHENICOL').
      // We should not attempt to match the class key against gene names — include
      // all collected items for these organisms (similar to ECOLI rules handling).
      if (['senterica', 'sentericaints'].includes(organism)) {
        return true;
      }

      if (['ecoli', 'decoli', 'shige', 'senterica', 'sentericaints'].includes(organism) && Array.isArray(statsKey)) {
        return statsKey.some(k => itemName === k);
      }

      return statKeyStr === '-' ? itemName !== '-' : itemName === statKeyStr;
    }) || [];

  const namesSet = new Set();
  for (const [key, { names }] of Object.entries(columnDataMap)) {
    if (statsList.find(item => item.name === key) && names) {
      for (const n of names) namesSet.add(n);
    }
  }

  // Additional diagnostics: if we collected item entries but ended up with no
  // sample names, log detailed structures to help debug senterica/sentericaints.
  if (
    ['senterica', 'sentericaints', 'ecoli', 'decoli', 'shige'].includes(organism) &&
    Object.keys(columnDataMap).length > 0 &&
    namesSet.size === 0
  ) {
    try {
      // diagnostics removed
    } catch (e) {
      // ignore
    }
  }

  // For ECOLI-like organisms, genome names may not be available (no NAME field),
  // so use the direct resistantGenomeCount instead of namesSet.size
  const finalCount = useECOLIRules ? resistantGenomeCount : namesSet.size;

  const stats = {
    count: finalCount,
    percentage: Number(((finalCount / totalLength) * 100).toFixed(2)),
    names: Array.from(namesSet),
  };

  const baseReturn = {
    items,
    count: stats.count,
    percentage: stats.percentage,
  };

  if (addNames) baseReturn.names = isPan ? allDashNames : stats.names;
  if (noItems) delete baseReturn.items;
  if (isPan) {
    return {
      ...baseReturn,
      count: allDashCount,
      percentage: Number(((allDashCount / totalLength) * 100).toFixed(2)),
    };
  }

  return baseReturn;
}

// Function for NGONO MDR and XDR rules
const filterByRuleGroup = (list, rules) => {
  return list.filter(item => {
    return rules.every(rule => {
      const count = rule.columns.reduce((acc, col) => acc + (item[col] === rule.value ? 1 : 0), 0);
      return count >= rule.matches;
    });
  });
};

/**
 * The drug keys `generateStats` builds for every genotype-like entry, in the
 * order it builds them.
 *
 * Exported because `generateStats` no longer writes an entry for a drug that
 * scored zero, so the keys actually present on an entry are no longer the
 * whole list. Anything that needs the whole list — the AMR-by-genotype CSV
 * builds its header from it — asks here instead of enumerating the keys of
 * an arbitrary entry.
 *
 * @param {string} organism Organism identifier.
 * @returns {string[]} The drug keys, deduplicated.
 */
export function genotypeDrugNames(organism) {
  const orgKey = organism in statKeys ? organism : 'others';
  const sKeys = organism === 'kpneumo' ? statKeys[orgKey].concat(statKeysKPOnlyMarkers) : statKeys[orgKey];
  const names = sKeys.filter(x => !x.computed).map(x => x.name);

  if (MDR_DRUG_CLASSES[organism]) {
    names.push('MDR');
    if (statKeys[orgKey].some(x => x.name === 'XDR')) names.push('XDR');
  }

  if (organism === 'ngono') names.push('MDR', 'XDR');

  return Array.from(new Set(names));
}

/**
 * Record a drug result on a genotype-like entry, leaving out what says nothing.
 *
 * These per-entry drug objects are the bulk of the cached map data: one per
 * drug on every entry, and for K. pneumoniae the cgST dimension alone has
 * ~98,000 entries per region set, 85% of which are a single genome. Around two
 * thirds of the resulting objects read `count: 0`, and a drug a group does not
 * carry is the same information whether it is stored as zero or absent — so it
 * is left out, and read back as zero. That alone takes K. pneumoniae's two map
 * caches from 328 MB to 228 MB. An empty gene list, where one occurs, goes the
 * same way.
 *
 * Every consumer already reads these null-safely (`item.drugs[drug]?.count ?? 0`).
 * The two places that enumerated the keys instead of looking up the drugs they
 * wanted now take the list from `genotypeDrugNames`.
 *
 * @param {Object} bag The entry's `drugs` object.
 * @param {string} name Drug key.
 * @param {Object} value The result from `getMapStatsData`, or a plain count/percentage pair.
 */
function setDrugResult(bag, name, value) {
  if (!value || !value.count) return;
  if (Array.isArray(value.items) && value.items.length === 0) delete value.items;
  bag[name] = value;
}

const generateStats = (itemData, stats, organism, statKey, dataKey = 'GENOTYPE', noDrugs = false) => {
  const statMap = {};
  const groupedItems = {};
  const variableOptions = (organism === 'kpneumo' ? variableGraphOptions : variableGraphOptionsNG)
    .filter(x => x.graph)
    .map(x => x.mapValue);

  // Group items by dataKey value (e.g., GENOTYPE)
  for (const item of itemData) {
    const stat = item[dataKey]?.toString();
    if (!stat) continue;

    statMap[stat] = (statMap[stat] || 0) + 1;
    if (!groupedItems[stat]) groupedItems[stat] = [];
    groupedItems[stat].push(item);
  }

  const orgKey = organism in statKeys ? organism : 'others';
  stats[statKey].count = Object.keys(statMap).length;

  const items = [];

  for (const [stat, count] of Object.entries(statMap)) {
    const result = { name: stat, count };
    const dataWithGenFilter = groupedItems[stat];

    if (organism === 'kpneumo' && variableOptions.includes(statKey)) {
      result.ko = {
        O_locus: getMapStatsData({ itemData: dataWithGenFilter, columnKey: 'O_locus', statsKey: null, organism }),
        K_locus: getMapStatsData({ itemData: dataWithGenFilter, columnKey: 'K_locus', statsKey: null, organism }),
        O_type: getMapStatsData({ itemData: dataWithGenFilter, columnKey: 'O_type', statsKey: null, organism }),
      };
    }

    if (!noDrugs) {
      result.drugs = {};
      const sKeys = organism === 'kpneumo' ? statKeys[orgKey].concat(statKeysKPOnlyMarkers) : statKeys[orgKey];

      for (const statKeyItem of sKeys) {
        const { name, column, key, pansusceptible, computed, every } = statKeyItem;
        // Skip computed combination drugs (MDR, XDR, CipNS, CipR, PDR) — they don't map to DB columns
        if (computed) continue;
        if (pansusceptible && (organism === 'saureus' || organism === 'strepneumo')) {
          const nonPanRules = (organism === 'saureus' ? drugRulesSA : drugRulesSP).filter(
            r => !r.pansusceptible && !r.computed,
          );
          const panCount = dataWithGenFilter.filter(x =>
            nonPanRules.every(r => x[r.columnID]?.toString() !== '1'),
          ).length;
          setDrugResult(result.drugs, name, {
            count: panCount,
            percentage: dataWithGenFilter.length ? Number(((panCount / dataWithGenFilter.length) * 100).toFixed(2)) : 0,
          });
          continue;
        }

        // For GENOTYPE stats, always include items array so BubbleHeatmapGraph2 can show individual markers
        const noItems =
          statKey !== 'GENOTYPE' &&
          (!['kpneumo', 'ngono'].includes(organism) || !variableOptions.includes(statKey) || name === 'Pansusceptible');

        setDrugResult(
          result.drugs,
          name,
          getMapStatsData({
            itemData: dataWithGenFilter,
            columnKey: column, // can be string or array
            statsKey: ['ecoli', 'decoli', 'shige', 'senterica', 'sentericaints'].includes(organism) ? name : key, // use name for ECOLI rules
            noItems,
            organism,
            every,
          }),
        );

        // The loop above skips every computed entry, since none has a column to
        // read, so the category counts have to be added here. Magiorakos MDR for
        // any organism with a class map, and XDR only where its stat keys list
        // one — Shigella's is its own published definition, not a class count.
        if (MDR_DRUG_CLASSES[organism]) {
          const total = dataWithGenFilter.length;
          const asPct = n => (total ? Number(((n / total) * 100).toFixed(2)) : 0);
          const mdrCount = dataWithGenFilter.filter(x => isMDRByClassCount(x, organism)).length;
          setDrugResult(result.drugs, 'MDR', { count: mdrCount, percentage: asPct(mdrCount) });

          if (statKeys[orgKey].some(k => k.name === 'XDR')) {
            const xdrCount =
              organism === 'shige'
                ? dataWithGenFilter.filter(x => isShigellaXDR(x, organism)).length
                : dataWithGenFilter.filter(x => isXDRByClassCount(x, organism)).length;
            setDrugResult(result.drugs, 'XDR', { count: xdrCount, percentage: asPct(xdrCount) });
          }
        }
      }

      if (organism === 'ngono') {
        const statsMDR = filterByRuleGroup(dataWithGenFilter, drugRulesMDRXDR_NG.MDR) || [];
        const statsXDR = filterByRuleGroup(dataWithGenFilter, drugRulesMDRXDR_NG.XDR) || [];

        setDrugResult(result.drugs, 'MDR', {
          count: statsMDR.length,
          percentage: Number(((statsMDR.length / dataWithGenFilter.length) * 100).toFixed(2)),
        });
        setDrugResult(result.drugs, 'XDR', {
          count: statsXDR.length,
          percentage: Number(((statsXDR.length / dataWithGenFilter.length) * 100).toFixed(2)),
        });
      }
    }

    items.push(result);
  }

  // Sort and assign
  items.sort((a, b) => b.count - a.count);
  stats[statKey].items = items;

  // Compute sum
  stats[statKey].sum = items.reduce((sum, item) => sum + (item.count || 0), 0);
};

/**
 * Generate map visualization data for countries or regions
 *
 * Processes organism data to create geographic visualization data including
 * sample counts and drug resistance statistics for map display.
 *
 * @param {Object} params - Map data parameters
 * @param {Array} params.data - Organism data array
 * @param {Array|Object} params.items - Countries array or regions object to process
 * @param {string} params.organism - Organism identifier
 * @param {string} [params.type='country'] - Type of geographic aggregation ('country' or 'region')
 * @returns {Array} Map data with resistance statistics for visualization
 */
export function getMapData({ data, items, organism, type = 'country' }) {
  // Add validation for required parameters
  if (!data || !Array.isArray(data)) {
    console.warn('getMapData: data is not a valid array');
    return [];
  }

  if (!items || (!Array.isArray(items) && typeof items !== 'object')) {
    console.warn('getMapData: items is not a valid array or object');
    return [];
  }

  if (type === 'country' && !Array.isArray(items)) {
    console.warn('getMapData: expected `items` to be an array for type "country"');
    return [];
  }

  // Prevent processing extremely large datasets that could cause stack overflow
  if (data.length > 500000) {
    console.warn('getMapData: data array is extremely large, this may cause performance issues');
  }

  const mapData = [];
  const formattedItems = type === 'country' ? items : Object.keys({ ...items, All: '' }).sort();
  const pallete = generatePalleteForGenotypes(formattedItems);

  // Cache getCountryDisplayName and group by country
  const countryCache = {};
  const dataByCountry = {};

  for (const entry of data) {
    const rawCountry = entry.COUNTRY_ONLY;
    const country = countryCache[rawCountry] ?? (countryCache[rawCountry] = getCountryDisplayName(rawCountry));
    if (!dataByCountry[country]) dataByCountry[country] = [];
    dataByCountry[country].push(entry);
  }

  // Convert region item lists to Sets for faster lookup
  const itemSets = {};
  if (type !== 'country') {
    for (const item of formattedItems) {
      if (item !== 'All') {
        const listForItem = items && items[item];
        itemSets[item] = Array.isArray(listForItem) ? new Set(listForItem) : new Set();
      }
    }
  }

  for (const item of formattedItems) {
    let itemData;

    if (type === 'country') {
      itemData = dataByCountry[item] || [];
    } else if (item === 'All') {
      itemData = data;
    } else {
      // Merge all countries in region (use safe concatenation to avoid spread on very large arrays)
      itemData = [];
      const countriesInRegion = itemSets[item];
      if (countriesInRegion && countriesInRegion.size) {
        for (const country of countriesInRegion) {
          const countryData = dataByCountry[country];
          if (Array.isArray(countryData) && countryData.length) {
            itemData = itemData.concat(countryData);
          }
        }
      }
    }

    if (itemData.length === 0) continue;

    const stats = {
      GENOTYPE: { items: [], count: 0 },
    };

    generateStats(itemData, stats, organism, 'GENOTYPE', 'GENOTYPE');

    if (organism === 'kpneumo') {
      stats['CGST'] = { items: [], count: 0 };
      generateStats(itemData, stats, organism, 'CGST', 'cgST');

      stats['SUBLINEAGE'] = { items: [], count: 0 };
      generateStats(itemData, stats, organism, 'SUBLINEAGE', 'Sublineage');
    }

    if (['shige', 'decoli', 'ecoli'].includes(organism)) {
      for (const key of ['O_PREV', 'OH_PREV']) {
        stats[key] = { items: [], count: 0 };
        generateStats(itemData, stats, organism, key, key === 'O_PREV' ? 'O Antigen' : 'H Antigen');
        const namesToExclude = ['-', 'NA', 'Escherichia Coli', 'Escherichia', 'uncertain'];
        stats[key].items = stats[key].items.filter(x => {
          const hasExcludedName = namesToExclude.includes(x.name);
          if (hasExcludedName) {
            stats[key].sum -= x.count;
          }

          return !hasExcludedName;
        });
        stats[key].count = stats[key].items.length;
      }
    }

    if (['shige', 'decoli', 'sentericaints', 'ecoli', 'senterica'].includes(organism)) {
      stats['PATHOTYPE'] = { items: [], count: 0 };
      const col = organism === 'sentericaints' || organism === 'senterica' ? 'Serotype' : 'Pathovar';
      generateStats(itemData, stats, organism, 'PATHOTYPE', col);
    }

    if (organism === 'shige') {
      // LINcode lineage dimensions (derived per-genome in Dashboard.getInfoFromData):
      // numeric label (all species) + named alias (S. sonnei only). Genomes with
      // no match carry null and are skipped by generateStats' grouping.
      stats['LINCODE_NUM'] = { items: [], count: 0 };
      generateStats(itemData, stats, organism, 'LINCODE_NUM', 'lincodeNumeric');
      // The actual LINcode barcode (full 13-number string in the `LINcode`
      // field) for the 'LIN code prevalence' map view — grouped verbatim.
      stats['LINCODE_FULL'] = { items: [], count: 0 };
      generateStats(itemData, stats, organism, 'LINCODE_FULL', 'LINcode');
    }

    statKeys[organism in statKeys ? organism : 'others'].forEach(({ name, column, key, pansusceptible, every }) => {
      if (pansusceptible && (organism === 'saureus' || organism === 'strepneumo')) {
        const drugRules = organism === 'saureus' ? drugRulesSA : drugRulesSP;
        const nonPanRules = drugRules.filter(r => !r.pansusceptible);
        const panCount = itemData.filter(x => nonPanRules.every(r => x[r.columnID]?.toString() !== '1')).length;
        stats[name] = {
          count: panCount,
          percentage: itemData.length ? Number(((panCount / itemData.length) * 100).toFixed(2)) : 0,
        };
        return;
      }
      stats[name] = getMapStatsData({
        itemData,
        columnKey: column, // still used for non-ECOLI organisms
        statsKey: ['ecoli', 'decoli', 'shige', 'senterica', 'sentericaints'].includes(organism) ? name : key, // use name for ECOLI rules
        addNames: type === 'country',
        noItems: name === 'Pansusceptible',
        isPan: name === 'Pansusceptible' && amrLikeOrganisms.includes(organism),
        organism,
        every,
      });
    });

    if (organism === 'ngono') {
      stats['NGMAST'] = { items: [], count: 0 };
      generateStats(itemData, stats, organism, 'NGMAST', 'NG-MAST TYPE');

      const statsMDR = filterByRuleGroup(itemData, drugRulesMDRXDR_NG.MDR) || [];
      const statsXDR = filterByRuleGroup(itemData, drugRulesMDRXDR_NG.XDR) || [];

      stats['MDR'] = {
        count: statsMDR.length,
        percentage: Number(((statsMDR.length / itemData.length) * 100).toFixed(2)),
        names: statsMDR?.map(item => item.NAME) || [],
      };
      stats['XDR'] = {
        count: statsXDR.length,
        percentage: Number(((statsXDR.length / itemData.length) * 100).toFixed(2)),
        names: statsXDR?.map(item => item.NAME) || [],
      };
    }

    // diagnostics removed

    mapData.push({
      name: item,
      count: itemData.length,
      stats,
      color: pallete[item],
    });
  }
  // console.log('getMapStatsData generated mapData for', mapData);
  return mapData;
}

// Retrieves data for years, genotypes, drugs, and unique genotypes based on the provided parameters.
export function getYearsData({ data, years, organism, getUniqueGenotypes = false }) {
  // // Add validation for required parameters
  // if (!data || !Array.isArray(data)) {
  //   console.warn('getYearsData: data is not a valid array');
  //   return { genotypesData: [], drugsData: [], genotypesAndDrugsData: {}, uniqueGenotypes: [] };
  // }

  // if (!years || !Array.isArray(years)) {
  //   console.warn('getYearsData: years is not a valid array');
  //   return { genotypesData: [], drugsData: [], genotypesAndDrugsData: {}, uniqueGenotypes: [] };
  // }

  // SINGLE-PASS PRE-INDEX: Build year index in ONE loop (much faster than calling filter 100+ times)
  const t0 = performance.now();
  const dataByYear = {};
  const yearSet = new Set(years.map(y => y.toString()));

  data.forEach(x => {
    if (x.DATE == null) return;
    const yearKey = x.DATE.toString();
    if (yearSet.has(yearKey)) {
      if (!dataByYear[yearKey]) {
        dataByYear[yearKey] = [];
      }
      dataByYear[yearKey].push(x);
    }
  });
  console.log(`⚡ Indexed ${data.length} records by year in ${(performance.now() - t0).toFixed(1)}ms`);

  const drugsData = [];
  const genotypesAndDrugsData = {};
  let uniqueGenotypes = [];
  let uniqueNGMAST = [];
  let uniqueCgST = [];
  let uniqueSublineages = [];
  const genotypesAndDrugsDataUniqueGenotypes = {};
  const NGMASTData = [];
  const cgSTData = [];
  const sublineageData = [];
  // shige LINcode lineage trends (genotype mapped from the LINcode)
  const lincodeNumericData = [];

  // Initialize data structures based on organism type
  const initializeDataStructures = rules => {
    rules.forEach(key => {
      genotypesAndDrugsData[key] = [];
      genotypesAndDrugsDataUniqueGenotypes[key] = [];
    });
  };

  if (organism === 'kpneumo') {
    initializeDataStructures(markersDrugsKP);
  } else if (organism === 'ngono') {
    initializeDataStructures(Object.keys(drugClassesRulesNG));
  } else if (organism === 'styphi') {
    initializeDataStructures(Object.keys(drugClassesRulesST));
  } else if (organism === 'senterica' || organism === 'sentericaints') {
    initializeDataStructures(markersDrugsSH);
  } else if (organism === 'saureus') {
    // Keyed by every rule the loop below iterates, not by the selector list.
    // `drugsSA` drops the drugs that are hidden from the selectors, so keying
    // on it left the hidden ones without an array and the loop pushed into
    // undefined — which threw before a single year was built.
    initializeDataStructures(drugRulesSA.map(x => x.key));
  } else if (organism === 'strepneumo') {
    initializeDataStructures(drugsSP);
  } else {
    initializeDataStructures(markersDrugsSH);
  }
  const genotypesData = years.map(year => {
    const yearData = dataByYear[year.toString()] || [];
    const count = yearData.length;
    const response = { name: year, count };

    if (count === 0) return response;

    // Calculate genotype stats
    const genotypeStats = yearData.reduce((acc, x) => {
      const genotype = x.GENOTYPE;
      acc[genotype] = (acc[genotype] || 0) + 1;
      return acc;
    }, {});

    // Calculate other genotype stats for Klebsiella
    let cgSTStats = {};
    let sublineageStats = {};
    let NGMASTStats = {};
    if (organism === 'kpneumo') {
      cgSTStats = yearData.reduce((acc, x) => {
        const cgST = x.cgST;
        // if (cgST && cgST !== '-' && cgST !== null && cgST !== undefined && cgST !== '' && cgST.toString().trim() !== '') {
        //   acc[cgST] = (acc[cgST] || 0) + 1;
        // }
        acc[cgST] = (acc[cgST] || 0) + 1;
        return acc;
      }, {});
      cgSTData.push({ ...response, ...cgSTStats });

      sublineageStats = yearData.reduce((acc, x) => {
        const sublineage = x.Sublineage;
        // if (sublineage && sublineage !== '-' && sublineage !== null && sublineage !== undefined && sublineage !== '' && sublineage.toString().trim() !== '') {
        //   acc[sublineage] = (acc[sublineage] || 0) + 1;
        // }
        acc[sublineage] = (acc[sublineage] || 0) + 1;
        return acc;
      }, {});
      sublineageData.push({ ...response, ...sublineageStats });
    } else if (organism === 'ngono') {
      NGMASTStats = yearData.reduce((acc, x) => {
        const NGMAST = x['NG-MAST TYPE'];
        // if (cgST && cgST !== '-' && cgST !== null && cgST !== undefined && cgST !== '' && cgST.toString().trim() !== '') {
        //   acc[cgST] = (acc[cgST] || 0) + 1;
        // }
        acc[NGMAST] = (acc[NGMAST] || 0) + 1;
        return acc;
      }, {});
      NGMASTData.push({ ...response, ...NGMASTStats });
    } else if (organism === 'shige') {
      // Per-year counts for each LINcode lineage dimension. Falsy values
      // (unmatched genomes) are skipped so they don't form a spurious group.
      const lincodeNumericStats = yearData.reduce((acc, x) => {
        const lin = x.lincodeNumeric;
        if (lin) acc[lin] = (acc[lin] || 0) + 1;
        return acc;
      }, {});
      lincodeNumericData.push({ ...response, ...lincodeNumericStats });
    }

    // Initialize drugStats
    const drugStats = {};

    if (count) {
      const calculateDrugStats = rules => {
        rules.forEach(rule => {
          const drugData = yearData.filter(x => {
            if ('requirements' in rule) {
              return rule.requirements.every(req =>
                req.values.some(
                  value =>
                    (amrLikeOrganisms.includes(organism) && x[req.columnID]?.includes(value)) ||
                    x[req.columnID] === value,
                ),
              );
            }

            return rule.values.some(
              value =>
                (amrLikeOrganisms.includes(organism) && x[rule.columnID]?.includes(value)) ||
                x[rule.columnID]?.toString() === value.toString(),
            );
          });
          drugStats[rule.key] = drugData.length;

          if (!amrLikeOrganisms.includes(organism) && rule.key === 'Ciprofloxacin NS') {
            // 'Ciprofloxacin NS' rule.values is ['CipNS','CipR'], so
            // drugStats['Ciprofloxacin NS'] already counts both (non-susceptible
            // = NS + R). Only set the disjoint 'Ciprofloxacin R' key here; do NOT
            // add it back into the NS total (would double-count CipR records).
            drugStats['Ciprofloxacin R'] = yearData.filter(x => x[rule.columnID] === 'CipR').length;
          }
        });

        if (organism === 'ngono') {
          const mdrCount = filterByRuleGroup(yearData, drugRulesMDRXDR_NG.MDR)?.length || 0;
          const xdrCount = filterByRuleGroup(yearData, drugRulesMDRXDR_NG.XDR)?.length || 0;

          drugStats['MDR'] = mdrCount;
          drugStats['XDR'] = xdrCount;
        }
      };

      if (organism === 'styphi') {
        calculateDrugStats(drugRulesST);
        Object.keys(drugClassesRulesST).forEach(key => {
          const filteredGenotypes = Object.entries(genotypeStats)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .reduce((acc, [genotype, count]) => {
              acc[genotype] = count;
              return acc;
            }, {});

          genotypesAndDrugsDataUniqueGenotypes[key].push(...Object.keys(filteredGenotypes));
          const drugClass = getDrugClassData({
            columnID: key,
            dataToFilter: yearData,
            drugClassesRules: drugClassesRulesST,
          });
          const item = { ...response, ...filteredGenotypes, ...drugClass, totalCount: count };
          delete item.count;
          genotypesAndDrugsData[key].push(item);
        });
      } else if (organism === 'kpneumo') {
        drugRulesKP.forEach(rule => {
          const drugData = yearData.filter(x => {
            if (rule.value) {
              return rule.columnIDs.every(id => x[id] === rule.value);
            }
            if (rule.every) {
              return rule.columnIDs.every(id => x[id] !== '-');
            }
            return rule.columnIDs.some(id => x[id] !== '-');
          });
          drugStats[rule.key] = drugData.length;
        });

        // Magiorakos, over the ten categories drugRulesKP scores. Not part of
        // the loop above because neither has a column of its own.
        drugStats['MDR'] = yearData.filter(x => isMDRByClassCount(x, organism)).length;
        drugStats['XDR'] = yearData.filter(x => isXDRByClassCount(x, organism)).length;
        drugStats['Pansusceptible'] = yearData.filter(x => x.num_resistance_classes === '0').length;

        markersDrugsKP.forEach(key => {
          const filteredGenotypes = Object.entries(genotypeStats)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .reduce((acc, [genotype, count]) => {
              acc[genotype] = count;
              return acc;
            }, {});

          genotypesAndDrugsDataUniqueGenotypes[key].push(...Object.keys(filteredGenotypes));

          const drugClass = getKPDrugClassData({ drugKey: key, dataToFilter: yearData });
          const item = { ...response, ...filteredGenotypes, ...drugClass, totalCount: count };
          delete item.count;

          genotypesAndDrugsData[key].push(item);
        });
      } else if (organism === 'ngono') {
        calculateDrugStats(drugRulesNG);

        Object.keys(drugClassesRulesNG).forEach(key => {
          const filteredGenotypes = Object.entries(genotypeStats)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .reduce((acc, [genotype, count]) => {
              acc[genotype] = count;
              return acc;
            }, {});

          genotypesAndDrugsDataUniqueGenotypes[key].push(...Object.keys(filteredGenotypes));
          const drugClass = getDrugClassData({
            columnID: key,
            dataToFilter: yearData,
            drugClassesRules: drugClassesRulesNG,
          });
          const item = { ...response, ...filteredGenotypes, ...drugClass, totalCount: count };
          delete item.count;

          genotypesAndDrugsData[key].push(item);
        });
      } else if (organism === 'saureus') {
        calculateDrugStats(drugRulesSA);
        const nonPanRulesSA = drugRulesSA.filter(r => !r.pansusceptible && !r.computed);
        // Magiorakos: MDR at three or more categories, or any MRSA by criterion
        // (i); XDR at all but two of the twelve categories we can score.
        drugStats['MDR'] = yearData.filter(x => isMDRByClassCount(x, organism)).length;
        drugStats['XDR'] = yearData.filter(x => isXDRByClassCount(x, organism)).length;
        drugStats['Pansusceptible'] = yearData.filter(x =>
          nonPanRulesSA.every(r => x[r.columnID]?.toString() !== '1'),
        ).length;

        drugRulesSA.forEach(rule => {
          const filteredGenotypes = Object.entries(genotypeStats)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .reduce((acc, [genotype, count]) => {
              acc[genotype] = count;
              return acc;
            }, {});

          genotypesAndDrugsDataUniqueGenotypes[rule.key].push(...Object.keys(filteredGenotypes));

          if (rule.computed) {
            // MDR is a count of resistant classes, not a column test, and it
            // has no determinants of its own, so it gets a count and no gene
            // breakdown. getMarkerDrugClassData would otherwise fall back to
            // the drugRules entry, read its null columnID and report zero.
            const computedCount =
              rule.key === 'XDR'
                ? yearData.filter(x => isXDRByClassCount(x, organism)).length
                : yearData.filter(x => isMDRByClassCount(x, organism)).length;
            const item = {
              ...response,
              ...filteredGenotypes,
              None: count - computedCount,
              resistantCount: computedCount,
              totalCount: count,
            };
            delete item.count;
            genotypesAndDrugsData[rule.key].push(item);
            return;
          }

          if (rule.pansusceptible) {
            const panCount = yearData.filter(x => nonPanRulesSA.every(r => x[r.columnID]?.toString() !== '1')).length;
            const item = { ...response, ...filteredGenotypes, None: panCount, resistantCount: 0, totalCount: count };
            delete item.count;
            genotypesAndDrugsData[rule.key].push(item);
            return;
          }

          const drugData = getSAMarkerGatedData(yearData, rule);

          const drugClass = getMarkerDrugClassData({
            drugKey: rule.key,
            dataToFilter: drugData,
            markerRules: markerRulesSA,
            fallbackDrugRules: drugRulesSA,
          });
          const item = { ...response, ...filteredGenotypes, ...drugClass, totalCount: drugData.length };
          delete item.count;

          genotypesAndDrugsData[rule.key].push(item);
        });
      } else if (organism === 'strepneumo') {
        calculateDrugStats(drugRulesSP);
        const nonPanRulesSP = drugRulesSP.filter(r => !r.pansusceptible && !r.computed);
        // MDR: three or more resistant drug classes (March 2026 review).
        drugStats['MDR'] = yearData.filter(x => isMDRByClassCount(x, organism)).length;
        drugStats['Pansusceptible'] = yearData.filter(x =>
          nonPanRulesSP.every(r => x[r.columnID]?.toString() !== '1'),
        ).length;

        drugRulesSP.forEach(rule => {
          const filteredGenotypes = Object.entries(genotypeStats)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .reduce((acc, [genotype, count]) => {
              acc[genotype] = count;
              return acc;
            }, {});

          genotypesAndDrugsDataUniqueGenotypes[rule.key].push(...Object.keys(filteredGenotypes));

          if (rule.computed) {
            // MDR is a count of resistant classes, not a column test, and it
            // has no determinants of its own, so it gets a count and no gene
            // breakdown. getMarkerDrugClassData would otherwise fall back to
            // the drugRules entry, read its null columnID and report zero.
            const computedCount =
              rule.key === 'XDR'
                ? yearData.filter(x => isXDRByClassCount(x, organism)).length
                : yearData.filter(x => isMDRByClassCount(x, organism)).length;
            const item = {
              ...response,
              ...filteredGenotypes,
              None: count - computedCount,
              resistantCount: computedCount,
              totalCount: count,
            };
            delete item.count;
            genotypesAndDrugsData[rule.key].push(item);
            return;
          }

          if (rule.pansusceptible) {
            const panCount = yearData.filter(x => nonPanRulesSP.every(r => x[r.columnID]?.toString() !== '1')).length;
            const item = { ...response, ...filteredGenotypes, None: panCount, resistantCount: 0, totalCount: count };
            delete item.count;
            genotypesAndDrugsData[rule.key].push(item);
            return;
          }

          const drugData = yearData.filter(x =>
            rule.values.some(val => x[rule.columnID]?.toString() === val.toString()),
          );
          const drugClass = getMarkerDrugClassData({
            drugKey: rule.key,
            dataToFilter: drugData,
            markerRules: markerRulesSP,
            fallbackDrugRules: drugRulesSP,
          });
          const item = { ...response, ...filteredGenotypes, ...drugClass, totalCount: drugData.length };
          delete item.count;

          genotypesAndDrugsData[rule.key].push(item);
        });
      } else {
        // ecoli, decoli, shige, senterica, sentericaints — Enterobase data
        // with AMRfinderplus fields.
        statKeysForOrganism(organism).forEach(drug => {
          if (drug.computed) {
            // Ciprofloxacin NS (≥1 marker) / Ciprofloxacin R (≥2 markers) are
            // kept separate for prevalence views; a combined Ciprofloxacin
            // (≥1 marker, i.e. same threshold as NS but labelled without the
            // NS/R split) is also emitted for marker views.
            if (drug.name === 'Ciprofloxacin NS' || drug.name === 'Ciprofloxacin') {
              drugStats[drug.name] = yearData.filter(x => countQuinoloneMarkers(x['Quinolone'], organism) >= 1).length;
            } else if (drug.name === 'Ciprofloxacin R') {
              drugStats[drug.name] = yearData.filter(x => countQuinoloneMarkers(x['Quinolone'], organism) >= 2).length;
            } else if (drug.name === SHIGE_XDR) {
              // Shigella keeps its own published XDR; the class count below is
              // only for MDR here. This branch must stay above it, because
              // SHIGE_XDR is the string 'XDR'.
              drugStats[drug.name] = yearData.filter(x => isShigellaXDR(x, organism)).length;
            } else if (drug.classCount) {
              drugStats[drug.name] =
                drug.name === 'XDR'
                  ? yearData.filter(x => isXDRByClassCount(x, organism)).length
                  : yearData.filter(x => isMDRByClassCount(x, organism)).length;
            }
            return;
          }
          drugStats[drug.name] = yearData.filter(x => drugMatchesRules(x, drug)).length;
        });

        markersDrugsSH.forEach(key => {
          const filteredGenotypes = Object.entries(genotypeStats)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .reduce((acc, [genotype, count]) => {
              acc[genotype] = count;
              return acc;
            }, {});

          genotypesAndDrugsDataUniqueGenotypes[key].push(...Object.keys(filteredGenotypes));

          const drugClass = getECOLIDrugClassData({ drugKey: key, dataToFilter: yearData, organism });
          const item = { ...response, ...filteredGenotypes, ...drugClass, totalCount: count };
          delete item.count;

          genotypesAndDrugsData[key].push(item);
        });
      }
      drugsData.push({ ...response, ...drugStats });
    }

    if (getUniqueGenotypes) {
      const sortedStatsGenotypes = Object.entries(genotypeStats)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 20)
        .reduce((acc, [genotype]) => {
          acc[genotype] = genotypeStats[genotype];
          return acc;
        }, {});

      uniqueGenotypes = uniqueGenotypes.concat(Object.keys(sortedStatsGenotypes));

      if (organism === 'kpneumo') {
        const sortedStatsCgST = Object.entries(cgSTStats)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 20)
          .reduce((acc, [cgST]) => {
            acc[cgST] = cgSTStats[cgST];
            return acc;
          }, {});

        uniqueCgST = uniqueCgST.concat(Object.keys(sortedStatsCgST));

        const sortedStatsSublineages = Object.entries(sublineageStats)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 20)
          .reduce((acc, [sublineage]) => {
            acc[sublineage] = sublineageStats[sublineage];
            return acc;
          }, {});

        uniqueSublineages = uniqueSublineages.concat(Object.keys(sortedStatsSublineages));
      } else if (organism === 'ngono') {
        const sortedStatsNGMAST = Object.entries(NGMASTStats)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 20)
          .reduce((acc, [NGMAST]) => {
            acc[NGMAST] = NGMASTStats[NGMAST];
            return acc;
          }, {});

        uniqueNGMAST = uniqueNGMAST.concat(Object.keys(sortedStatsNGMAST));
      }
    }

    return { ...response, ...genotypeStats };
  });

  if (getUniqueGenotypes) {
    uniqueGenotypes = [...new Set(uniqueGenotypes)];
    uniqueCgST = [...new Set(uniqueCgST)];
    uniqueSublineages = [...new Set(uniqueSublineages)];
    uniqueNGMAST = [...new Set(uniqueNGMAST)];
  }

  Object.keys(genotypesAndDrugsDataUniqueGenotypes).forEach(key => {
    const unique = [...new Set(genotypesAndDrugsDataUniqueGenotypes[key])];

    genotypesAndDrugsData[key].forEach(item => {
      unique.forEach(genotype => {
        if (!(genotype in item)) {
          item[genotype] = 0;
        }
      });
    });
  });

  return {
    genotypesData: genotypesData.filter(x => x.count > 0),
    drugsData,
    uniqueGenotypes,
    genotypesAndDrugsData,
    cgSTData,
    sublineageData,
    lincodeNumericData: lincodeNumericData.filter(x => x.count > 0),
    uniqueCgST,
    uniqueSublineages,
    uniqueNGMAST,
    NGMASTData: NGMASTData.filter(x => x.count > 0),
  };
}

export function getKOYearsData({ data, years }) {
  const KOData = { O_locus: [], K_locus: [], O_type: [] };
  const uniqueKO = { O_locus: [], K_locus: [], O_type: [] };

  const statKeys = ['O_locus', 'K_locus', 'O_type'];

  const computeStats = (items, key) => {
    const stats = items.reduce((acc, x) => {
      const val = x[key];
      if (val !== '-') {
        acc[val] = (acc[val] || 0) + 1;
      }
      return acc;
    }, {});

    const topStats = Object.entries(stats)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 20)
      .reduce((acc, [item]) => {
        acc[item] = stats[item];
        return acc;
      }, {});

    return { stats, topKeys: Object.keys(topStats) };
  };

  years.forEach(year => {
    const yearData = data.filter(x => x.DATE != null && x.DATE.toString() === year.toString());
    const count = yearData.length;
    const response = { name: year, count };

    if (count === 0) {
      statKeys.forEach(key => KOData[key].push(response));
      return;
    }

    statKeys.forEach(key => {
      const { stats, topKeys } = computeStats(yearData, key);
      KOData[key].push({ ...response, ...stats });
      uniqueKO[key] = uniqueKO[key].concat(topKeys);
    });
  });

  // Deduplicate and sort
  statKeys.forEach(key => {
    uniqueKO[key] = [...new Set(uniqueKO[key])].sort();
  });

  return { KOYearsData: KOData, uniqueKO };
}

export function getDrugsCountriesData({ data, items, organism, type = 'country' }) {
  const drugsData = {};

  // Initialize data structures based on organism type
  const initializeDataStructures = rules => {
    rules.forEach(key => {
      drugsData[key] = [];
    });
  };

  // Determine applicable rules
  const isKP = organism === 'kpneumo';
  const isST = organism === 'styphi';
  const isSGono = organism === 'ngono';
  const rules = isKP
    ? markersDrugsKP
    : isST
      ? Object.keys(drugClassesRulesST)
      : isSGono
        ? Object.keys(drugClassesRulesNG)
        : statKeys[organism]?.map(drug => drug.name) || [];

  if (rules.length === 0) {
    console.warn(`getDrugsCountriesData: No rules found for organism ${organism}`);
  }

  initializeDataStructures(rules);

  // SINGLE-PASS PRE-INDEX: Build country/region index in ONE loop
  const t0 = performance.now();
  const dataByCountry = {};
  const itemList = type === 'country' ? items : Object.keys(items).sort();

  // Initialize empty arrays for all items
  itemList.forEach(item => {
    dataByCountry[item] = [];
  });

  // For region-type, build a reverse lookup: country -> [regions]
  const countryToRegions = {};
  if (type === 'region') {
    Object.entries(items).forEach(([region, countries]) => {
      countries.forEach(country => {
        if (!countryToRegions[country]) {
          countryToRegions[country] = [];
        }
        countryToRegions[country].push(region);
      });
    });
  }

  // Single pass through data with O(1) lookup
  data.forEach(x => {
    const country = getCountryDisplayName(x.COUNTRY_ONLY);
    if (type === 'country') {
      if (country in dataByCountry) {
        dataByCountry[country].push(x);
      }
    } else {
      // Region-type: use reverse lookup for O(1) instead of O(m)
      const regions = countryToRegions[country];
      if (regions) {
        regions.forEach(region => {
          dataByCountry[region].push(x);
        });
      }
    }
  });
  console.log(`⚡ Indexed ${data.length} records by ${type} in ${(performance.now() - t0).toFixed(1)}ms`);

  itemList.forEach(item => {
    const itemData = dataByCountry[item] || [];
    const count = itemData.length;
    const response = { name: item, count };

    if (count === 0) return response;

    // Compute drug marker data for geographic comparisons
    if (count >= 10) {
      rules.forEach(key => {
        const drugClassData = { ...response, totalCount: count };

        // Compute marker counts based on organism type
        if (isKP) {
          Object.assign(drugClassData, getKPDrugClassData({ drugKey: key, dataToFilter: itemData }));
        } else if (isST) {
          Object.assign(
            drugClassData,
            getDrugClassData({
              columnID: key,
              dataToFilter: itemData,
              drugClassesRules: drugClassesRulesST,
            }),
          );
        } else if (isSGono) {
          Object.assign(
            drugClassData,
            getDrugClassData({
              columnID: key,
              dataToFilter: itemData,
              drugClassesRules: drugClassesRulesNG,
            }),
          );
        } else if (['senterica', 'sentericaints'].includes(organism)) {
          Object.assign(drugClassData, getECOLIDrugClassData({ drugKey: key, dataToFilter: itemData, organism }));
        } else if (organism === 'saureus') {
          const rule = drugRulesSA.find(r => r.key === key);
          if (rule) {
            if (rule.computed) {
              // MDR: a class count, with no determinants of its own.
              const computedCount =
                rule.key === 'XDR'
                  ? itemData.filter(x => isXDRByClassCount(x, organism)).length
                  : itemData.filter(x => isMDRByClassCount(x, organism)).length;
              Object.assign(drugClassData, {
                None: itemData.length - computedCount,
                resistantCount: computedCount,
              });
            } else if (rule.pansusceptible) {
              const nonPanRules = drugRulesSA.filter(r => !r.pansusceptible && !r.computed);
              const panCount = itemData.filter(x => nonPanRules.every(r => x[r.columnID]?.toString() !== '1')).length;
              Object.assign(drugClassData, { None: panCount, resistantCount: 0 });
            } else {
              Object.assign(
                drugClassData,
                getMarkerDrugClassData({
                  drugKey: key,
                  dataToFilter: itemData,
                  markerRules: markerRulesSA,
                  fallbackDrugRules: drugRulesSA,
                }),
              );
            }
          }
        } else if (organism === 'strepneumo') {
          const rule = drugRulesSP.find(r => r.key === key);
          if (rule) {
            if (rule.computed) {
              // MDR: a class count, with no determinants of its own.
              const computedCount =
                rule.key === 'XDR'
                  ? itemData.filter(x => isXDRByClassCount(x, organism)).length
                  : itemData.filter(x => isMDRByClassCount(x, organism)).length;
              Object.assign(drugClassData, {
                None: itemData.length - computedCount,
                resistantCount: computedCount,
              });
            } else if (rule.pansusceptible) {
              const nonPanRules = drugRulesSP.filter(r => !r.pansusceptible && !r.computed);
              const panCount = itemData.filter(x => nonPanRules.every(r => x[r.columnID]?.toString() !== '1')).length;
              Object.assign(drugClassData, { None: panCount, resistantCount: 0 });
            } else {
              Object.assign(
                drugClassData,
                getMarkerDrugClassData({
                  drugKey: key,
                  dataToFilter: itemData,
                  markerRules: markerRulesSP,
                  fallbackDrugRules: drugRulesSP,
                }),
              );
            }
          }
        } else {
          // For ecoli, decoli, shige
          Object.assign(drugClassData, getECOLIDrugClassData({ drugKey: key, dataToFilter: itemData, organism }));
        }

        drugsData[key].push(drugClassData);
      });
    }
  });

  return { drugsData };
}

/*function getYearsLocationData({ yearData, items, rule, type = 'country', drugClassResponse, organism }) {
  const drugClass = { items: {} };

  (type === 'country' ? items : Object.keys(items).sort()).forEach(item => {
    const countryData = yearData.filter(x => {
      const country = getCountryDisplayName(x.COUNTRY_ONLY);

      if (type === 'country') {
        return country === item;
      }
      return items[item].includes(country);
    });

    const countryDrugClasses = {
      totalCount: countryData.length,
      resistantCount: 0,
    };

    if (['styphi', 'ngono'].includes(organism)) {
      (organism === 'styphi' ? drugClassesRulesST : drugClassesRulesNG)[rule.key].forEach(classRule => {
        const classRuleName = classRule.name;

        countryDrugClasses[classRuleName] = countryData.filter(x => {
          return classRule.rules.every(r =>
            rule.key === 'Pansusceptible' && !classRule.susceptible
              ? x[r.columnID]?.toString() !== r.value.toString()
              : x[r.columnID]?.toString() === r.value.toString(),
          );
        }).length;

        if (classRule.susceptible) {
          countryDrugClasses.resistantCount = countryDrugClasses.totalCount - countryDrugClasses[classRuleName];
        }
      });
    } else if (organism === 'kpneumo') {
      Object.assign(countryDrugClasses, getKPDrugClassData({ drugKey: rule, dataToFilter: countryData }));
    } else {
    }

    drugClassResponse[item] = countryDrugClasses.resistantCount;
    drugClassResponse.resistantCount += countryDrugClasses.resistantCount;
    drugClass.items[item] = { ...countryDrugClasses };
  });

  return drugClass;
}*/

// Get data for frequencies and determinants graphs
export function getGenotypesData({
  data,
  genotypes,
  ngmast,
  _pathotypes,
  _serotypes,
  organism,
  _years,
  _countries,
  _regions,
  _dataForGeographic,
}) {
  // // Add validation for required parameters
  // if (!data || !Array.isArray(data)) {
  //   console.warn('getGenotypesData: data is not a valid array');
  //   return { genotypesDrugsData: [], genotypesDrugClassesData: {} };
  // }

  // if (!genotypes || !Array.isArray(genotypes)) {
  //   console.warn('getGenotypesData: genotypes is not a valid array');
  //   return { genotypesDrugsData: [], genotypesDrugClassesData: {} };
  // }

  const genotypesDrugClassesData = {};
  const ngMastDrugClassesData = {};
  const countriesDrugClassesData = {};
  const regionsDrugClassesData = {};

  const organismDrugMap = {
    styphi: { list: Object.keys(drugClassesRulesST), keyFn: key => key },
    ngono: { list: drugRulesNG.filter(d => d.key !== 'Pansusceptible'), keyFn: drug => drug.key },
    kpneumo: { list: markersDrugsKP, keyFn: key => key },
    senterica: { list: statKeys['senterica'], keyFn: drug => drug.name },
    sentericaints: { list: statKeys['sentericaints'], keyFn: drug => drug.name },
    ecoli: { list: statKeys['ecoli'], keyFn: drug => drug.name },
    decoli: { list: statKeys['decoli'], keyFn: drug => drug.name },
    shige: { list: statKeys['shige'], keyFn: drug => drug.name },
    saureus: { list: drugRulesSA, keyFn: drug => drug.key },
    strepneumo: { list: drugRulesSP, keyFn: drug => drug.key },
  };

  const config = organismDrugMap[organism];
  if (config) {
    config.list.forEach(item => {
      const key = config.keyFn(item);
      genotypesDrugClassesData[key] = [];
      ngMastDrugClassesData[key] = [];
      // countriesDrugClassesData[key] = [];
      // regionsDrugClassesData[key] = [];
    });
  }

  // SINGLE-PASS PRE-INDEX: Build genotype index in ONE loop
  const t0 = performance.now();
  const dataByGenotype = {};
  const genotypeSet = new Set(genotypes.map(g => g.toString()));

  data.forEach(x => {
    const genotypeKey = x.GENOTYPE?.toString();
    if (genotypeKey && genotypeSet.has(genotypeKey)) {
      if (!dataByGenotype[genotypeKey]) {
        dataByGenotype[genotypeKey] = [];
      }
      dataByGenotype[genotypeKey].push(x);
    }
  });
  console.log(`⚡ Indexed ${data.length} records by genotype in ${(performance.now() - t0).toFixed(1)}ms`);

  // Genotypes
  const genotypesDrugsData = genotypes.map(genotype => {
    const genotypeData = dataByGenotype[genotype.toString()] || [];
    const response = {
      name: genotype,
      totalCount: genotypeData.length,
      resistantCount: 0,
    };

    const drugClassResponse = {
      name: genotype,
      totalCount: genotypeData.length,
      resistantCount: 0,
    };

    if (organism === 'styphi') {
      drugRulesST.forEach(rule => {
        const drugData = genotypeData.filter(x => rule.values.map(String).includes(String(x[rule.columnID])));
        response[rule.key] = drugData.length;

        if (rule.key === 'Ciprofloxacin NS') {
          // 'Ciprofloxacin NS' rule.values is ['CipNS','CipR']; response['Ciprofloxacin NS']
          // already counts both disjoint categories (non-susceptible = NS + R).
          // Only split out 'Ciprofloxacin R' here — do NOT add it back into the
          // NS total (would double-count).
          response['Ciprofloxacin R'] = genotypeData.filter(x => x[rule.columnID] === 'CipR').length;
        }

        // Only process drug classes if the rule key exists in drugClassesRulesST
        const key = rule.key === 'Ciprofloxacin NS' ? 'Ciprofloxacin' : rule.key;
        if (drugClassesRulesST[key]) {
          const drugClass = { ...drugClassResponse };

          drugClassesRulesST[key].forEach(classRule => {
            const classRuleName = classRule.name;

            drugClass[classRuleName] = genotypeData.filter(x => {
              return classRule.rules.every(r =>
                key === 'Pansusceptible' && !classRule.susceptible
                  ? x[r.columnID]?.toString() !== r.value.toString()
                  : x[r.columnID]?.toString() === r.value.toString(),
              );
            }).length;

            if (classRule.susceptible) {
              drugClass.resistantCount = drugClass.totalCount - drugClass[classRuleName];
            }
          });

          genotypesDrugClassesData[key].push(drugClass);
        }
      });
    } else if (organism === 'kpneumo') {
      drugRulesKP.forEach(rule => {
        const drugData = genotypeData.filter(x => {
          if (rule.value) {
            return rule.columnIDs.every(id => x[id] === rule.value);
          }
          if (rule.every) {
            return rule.columnIDs.every(id => x[id] !== '-');
          }
          return rule.columnIDs.some(id => x[id] !== '-');
        });
        response[rule.key] = drugData.length;
      });

      response['MDR'] = genotypeData.filter(x => isMDRByClassCount(x, organism)).length;
      response['XDR'] = genotypeData.filter(x => isXDRByClassCount(x, organism)).length;
      const susceptible = genotypeData.filter(x => x.num_resistance_classes?.toString() === '0');
      response['Pansusceptible'] = susceptible.length;

      markersDrugsKP.forEach(key => {
        const drugClass = {
          ...drugClassResponse,
          ...getKPDrugClassData({ drugKey: key, dataToFilter: genotypeData }),
        };
        genotypesDrugClassesData[key].push(drugClass);
      });
    } else if (organism === 'ngono') {
      drugRulesNG.forEach(rule => {
        const drugData = genotypeData.filter(x => rule.values.map(String).includes(String(x[rule.columnID])));
        response[rule.key] = drugData.length;

        if (drugClassesRulesNG[rule.key]) {
          const drugClass = { ...drugClassResponse };

          drugClassesRulesNG[rule.key].forEach(classRule => {
            const classRuleName = classRule.name;

            drugClass[classRuleName] = genotypeData.filter(x => {
              return classRule.rules.every(r => x[r.columnID]?.toString() === r.value.toString());
            }).length;

            if (classRule.susceptible) {
              drugClass.resistantCount = drugClass.totalCount - drugClass[classRuleName];
            }
          });
          genotypesDrugClassesData[rule.key].push(drugClass);
        }
      });
    } else if (organism === 'saureus') {
      const nonPanRulesSA = drugRulesSA.filter(r => !r.pansusceptible && !r.computed);
      drugRulesSA.forEach(rule => {
        if (rule.computed) {
          // See the note in getYearsData: a class count, with no determinants.
          response[rule.key] =
            rule.key === 'XDR'
              ? genotypeData.filter(x => isXDRByClassCount(x, organism)).length
              : genotypeData.filter(x => isMDRByClassCount(x, organism)).length;
          return;
        }

        if (rule.pansusceptible) {
          const panCount = genotypeData.filter(x => nonPanRulesSA.every(r => x[r.columnID]?.toString() !== '1')).length;
          response[rule.key] = panCount;
          genotypesDrugClassesData[rule.key].push({ ...drugClassResponse, None: panCount, resistantCount: 0 });
          return;
        }
        const phenotypeResistantCount = genotypeData.filter(x =>
          rule.values.some(val => x[rule.columnID]?.toString() === val.toString()),
        ).length;
        response[rule.key] = phenotypeResistantCount;

        // Marker-gated subset (phenotype-resistant AND carries a known marker gene),
        // matching getYearsData so the two "AMR marker" plots agree.
        const drugData = getSAMarkerGatedData(genotypeData, rule);

        const drugClass = {
          ...drugClassResponse,
          ...getMarkerDrugClassData({
            drugKey: rule.key,
            dataToFilter: drugData,
            markerRules: markerRulesSA,
            fallbackDrugRules: drugRulesSA,
          }),
          totalCount: drugData.length,
        };
        genotypesDrugClassesData[rule.key].push(drugClass);
      });
    } else if (organism === 'strepneumo') {
      const nonPanRulesSP = drugRulesSP.filter(r => !r.pansusceptible && !r.computed);
      drugRulesSP.forEach(rule => {
        if (rule.computed) {
          // See the note in getYearsData: a class count, with no determinants.
          response[rule.key] =
            rule.key === 'XDR'
              ? genotypeData.filter(x => isXDRByClassCount(x, organism)).length
              : genotypeData.filter(x => isMDRByClassCount(x, organism)).length;
          return;
        }

        if (rule.pansusceptible) {
          const panCount = genotypeData.filter(x => nonPanRulesSP.every(r => x[r.columnID]?.toString() !== '1')).length;
          response[rule.key] = panCount;
          genotypesDrugClassesData[rule.key].push({ ...drugClassResponse, None: panCount, resistantCount: 0 });
          return;
        }
        const drugData = genotypeData.filter(x =>
          rule.values.some(val => x[rule.columnID]?.toString() === val.toString()),
        );
        response[rule.key] = drugData.length;

        const drugClass = {
          ...drugClassResponse,
          ...getMarkerDrugClassData({
            drugKey: rule.key,
            dataToFilter: drugData,
            markerRules: markerRulesSP,
            fallbackDrugRules: drugRulesSP,
          }),
          totalCount: drugData.length,
        };
        genotypesDrugClassesData[rule.key].push(drugClass);
      });
    } else {
      statKeysForOrganism(organism).forEach(drug => {
        // Computed drugs — NS (≥1 marker), R (≥2 markers), and combined
        // Ciprofloxacin (≥1 marker) for marker-oriented views.
        if (drug.computed) {
          if (drug.name === 'Ciprofloxacin NS' || drug.name === 'Ciprofloxacin') {
            response[drug.name] = genotypeData.filter(x => countQuinoloneMarkers(x['Quinolone'], organism) >= 1).length;
          } else if (drug.name === 'Ciprofloxacin R') {
            response[drug.name] = genotypeData.filter(x => countQuinoloneMarkers(x['Quinolone'], organism) >= 2).length;
          } else if (drug.name === SHIGE_XDR) {
            // Above the class count on purpose: SHIGE_XDR is the string 'XDR'.
            response[drug.name] = genotypeData.filter(x => isShigellaXDR(x, organism)).length;
          } else if (drug.classCount) {
            response[drug.name] =
              drug.name === 'XDR'
                ? genotypeData.filter(x => isXDRByClassCount(x, organism)).length
                : genotypeData.filter(x => isMDRByClassCount(x, organism)).length;
          } else {
            response[drug.name] = 0;
          }
          // Populate drill-down (gene breakdown) for the heatmap.
          const drugClass = {
            ...drugClassResponse,
            ...getECOLIDrugClassData({ drugKey: drug.name, dataToFilter: genotypeData, organism }),
          };
          genotypesDrugClassesData[drug.name]?.push(drugClass);
          return;
        }

        const drugData = genotypeData.filter(x => drugMatchesRules(x, drug));

        response[drug.name] = drugData.length;

        if (drug.name !== 'Pansusceptible') {
          const drugClass = {
            ...drugClassResponse,
            ...getECOLIDrugClassData({ drugKey: drug.name, dataToFilter: genotypeData, organism }),
          };
          genotypesDrugClassesData[drug.name].push(drugClass);
        }
      });
    }

    response.resistantCount =
      response['Pansusceptible'] != null ? response.totalCount - response['Pansusceptible'] : response.totalCount;
    return response;
  });

  // Ngmast for ngono
  if (organism === 'ngono') {
    ngmast.forEach(ng => {
      const ngmastData = data.filter(x => x['NG-MAST TYPE']?.toString() === ng);
      const drugClassResponse = {
        name: ng,
        totalCount: ngmastData.length,
        resistantCount: 0,
      };

      drugRulesNG.forEach(rule => {
        if (drugClassesRulesNG[rule.key]) {
          const drugClass = { ...drugClassResponse };

          drugClassesRulesNG[rule.key].forEach(classRule => {
            const classRuleName = classRule.name;

            drugClass[classRuleName] = ngmastData.filter(x => {
              return classRule.rules.every(r => x[r.columnID]?.toString() === r.value.toString());
            }).length;

            if (classRule.susceptible) {
              drugClass.resistantCount = drugClass.totalCount - drugClass[classRuleName];
            }
          });
          ngMastDrugClassesData[rule.key].push(drugClass);
        }
      });
    });

    Object.keys(ngMastDrugClassesData).forEach(key => {
      ngMastDrugClassesData[key].sort((a, b) => b.resistantCount - a.resistantCount);
      ngMastDrugClassesData[key] = ngMastDrugClassesData[key].slice(0, 10);
      ngMastDrugClassesData[key].forEach(item => delete item['None']);
    });
  }

  genotypesDrugsData.sort((a, b) => b.totalCount - a.totalCount);
  Object.keys(genotypesDrugClassesData).forEach(key => {
    genotypesDrugClassesData[key].sort((a, b) => b.resistantCount - a.resistantCount);
    genotypesDrugClassesData[key] = genotypesDrugClassesData[key].slice(0, 10);
    genotypesDrugClassesData[key].forEach(item => delete item['None']);
  });

  // Pathotype-level marker data for ecoli-like organisms (shige, decoli, ecoli, senterica, sentericaints)
  const pathotypesDrugClassesData = {};
  const pathotypeOrganisms = ['shige', 'decoli', 'ecoli', 'senterica', 'sentericaints']; // senterica/sentericaints use Serotype (serotypes)
  if (pathotypeOrganisms.includes(organism)) {
    const pathotypeConfig = organismDrugMap[organism];
    if (pathotypeConfig) {
      pathotypeConfig.list.forEach(item => {
        const key = pathotypeConfig.keyFn(item);
        pathotypesDrugClassesData[key] = [];
      });
    }

    const pathotypeCol = ['sentericaints', 'senterica'].includes(organism) ? 'Serotype' : 'Pathovar';
    const dataByPathotype = {};
    data.forEach(x => {
      const pKey = x[pathotypeCol]?.toString();
      if (pKey && pKey !== 'NA' && pKey !== '-' && pKey !== '') {
        if (!dataByPathotype[pKey]) dataByPathotype[pKey] = [];
        dataByPathotype[pKey].push(x);
      }
    });

    Object.keys(dataByPathotype).forEach(pathotype => {
      const pathotypeData = dataByPathotype[pathotype];
      const drugClassResponse = { name: pathotype, totalCount: pathotypeData.length, resistantCount: 0 };

      statKeysForOrganism(organism).forEach(drug => {
        if (!pathotypesDrugClassesData[drug.name]) return;
        const drugClass = {
          ...drugClassResponse,
          ...getECOLIDrugClassData({ drugKey: drug.name, dataToFilter: pathotypeData, organism }),
        };
        pathotypesDrugClassesData[drug.name].push(drugClass);
      });
    });

    Object.keys(pathotypesDrugClassesData).forEach(key => {
      pathotypesDrugClassesData[key].sort((a, b) => b.totalCount - a.totalCount);
      pathotypesDrugClassesData[key].forEach(item => delete item['None']);
    });
  }

  // shige: LINcode lineage marker data for the BAMRH heatmap. Mirrors the
  // pathotype block but groups by the LINcode-derived genotype so the
  // 'AMR marker by genotype' heatmap can plot markers per lineage.
  const lincodeDrugClassesData = {};
  if (organism === 'shige') {
    const buildLincodeDrugClasses = (groupField, target) => {
      statKeysForOrganism(organism).forEach(drug => {
        if (drug.name !== 'Pansusceptible') target[drug.name] = [];
      });

      const byGroup = {};
      data.forEach(x => {
        const k = x[groupField]?.toString();
        if (k && k !== 'NA' && k !== '-' && k !== '') {
          if (!byGroup[k]) byGroup[k] = [];
          byGroup[k].push(x);
        }
      });

      Object.keys(byGroup).forEach(name => {
        const groupData = byGroup[name];
        const drugClassResponse = { name, totalCount: groupData.length, resistantCount: 0 };
        statKeysForOrganism(organism).forEach(drug => {
          if (!target[drug.name]) return;
          target[drug.name].push({
            ...drugClassResponse,
            ...getECOLIDrugClassData({ drugKey: drug.name, dataToFilter: groupData, organism }),
          });
        });
      });

      Object.keys(target).forEach(key => {
        target[key].sort((a, b) => b.totalCount - a.totalCount);
        target[key].forEach(item => delete item['None']);
      });
    };

    buildLincodeDrugClasses('lincodeNumeric', lincodeDrugClassesData);
  }

  // Years
  // years.forEach(year => {
  //   const yearData = (dataForGeographic || data).filter(x => x.DATE.toString() === year.toString());

  //   const drugClassResponse = {
  //     name: year,
  //     totalCount: yearData.length,
  //     resistantCount: 0,
  //   };
  //   const drugClassResponseR = { ...drugClassResponse };

  //   if (organism === 'styphi') {
  //     drugRulesST.forEach(rule => {
  //       drugClassResponse.resistantCount = 0;
  //       const countryDrugClass = getYearsLocationData({
  //         drugClassResponse: drugClassResponse,
  //         items: countries,
  //         rule,
  //         yearData,
  //         organism,
  //       });
  //       countriesDrugClassesData[rule.key].push({ ...drugClassResponse, ...countryDrugClass });

  //       const regionDrugClass = getYearsLocationData({
  //         drugClassResponse: drugClassResponseR,
  //         items: regions,
  //         rule,
  //         yearData,
  //         type: 'region',
  //         organism,
  //       });
  //       regionsDrugClassesData[rule.key].push({ ...drugClassResponseR, ...regionDrugClass });
  //     });
  //   } else if (organism === 'kpneumo') {
  //     markersDrugsKP.forEach(key => {
  //       drugClassResponse.resistantCount = 0;
  //       const countryDrugClass = getYearsLocationData({
  //         drugClassResponse: drugClassResponse,
  //         items: countries,
  //         yearData,
  //         organism,
  //         rule: key,
  //       });
  //       countriesDrugClassesData[key].push({ ...drugClassResponse, ...countryDrugClass });

  //       const regionDrugClass = getYearsLocationData({
  //         drugClassResponse: drugClassResponseR,
  //         items: regions,
  //         yearData,
  //         type: 'region',
  //         organism,
  //         rule: key,
  //       });
  //       regionsDrugClassesData[key].push({ ...drugClassResponseR, ...regionDrugClass });
  //     });
  //   } else if (organism === 'ngono') {
  //     const drugClassesToInclude = ['Azithromycin', 'Ceftriaxone'];
  //     drugRulesNG.forEach(rule => {
  //       drugClassResponse.resistantCount = 0;
  //       if (drugClassesToInclude.includes(rule.key)) {
  //         const countryDrugClass = getYearsLocationData({
  //           drugClassResponse: drugClassResponse,
  //           items: countries,
  //           rule,
  //           yearData,
  //           organism,
  //         });
  //         countriesDrugClassesData[rule.key].push({ ...drugClassResponse, ...countryDrugClass });

  //         const regionDrugClass = getYearsLocationData({
  //           drugClassResponse: drugClassResponseR,
  //           items: regions,
  //           rule,
  //           yearData,
  //           type: 'region',
  //           organism,
  //         });
  //         regionsDrugClassesData[rule.key].push({ ...drugClassResponseR, ...regionDrugClass });
  //       }
  //     });
  //   } else {
  //     drugRulesINTS.forEach(rule => {
  //       drugClassResponse.resistantCount = 0;
  //       const countryDrugClass = getYearsLocationData({
  //         drugClassResponse: drugClassResponse,
  //         items: countries,
  //         rule,
  //         yearData,
  //         organism,
  //       });
  //       countriesDrugClassesData[rule.key].push({ ...drugClassResponse, ...countryDrugClass });

  //       const regionDrugClass = getYearsLocationData({
  //         drugClassResponse: drugClassResponseR,
  //         items: regions,
  //         rule,
  //         yearData,
  //         type: 'region',
  //         organism,
  //       });
  //       regionsDrugClassesData[rule.key].push({ ...drugClassResponseR, ...regionDrugClass });
  //     });
  //   }
  // });

  return {
    genotypesDrugsData,
    genotypesDrugClassesData,
    countriesDrugClassesData,
    regionsDrugClassesData,
    ngMastDrugClassesData,
    pathotypesDrugClassesData,
    lincodeDrugClassesData,
  };
}

// Get data for NG_MAST MapView
// export function getNgmastData({ data, ngmast, organism }) {
//   if (organism !== 'ngono') {
//     return { ngmastDrugClassesData: {}, ngmastDrugData: [] };
//   }

//   // // Add validation for required parameters
//   // if (!data || !Array.isArray(data)) {
//   //   console.warn('getNgmastData: data is not a valid array');
//   //   return { ngmastDrugClassesData: {}, ngmastDrugData: [] };
//   // }

//   // if (!ngmast || !Array.isArray(ngmast)) {
//   //   console.warn('getNgmastData: ngmast is not a valid array');
//   //   return { ngmastDrugClassesData: {}, ngmastDrugData: [] };
//   // }

//   // Initialize ngmastDrugClassesData based on drugClassesRulesNG
//   const ngmastDrugClassesData = {};
//   Object.keys(drugClassesRulesNG).forEach(key => {
//     ngmastDrugClassesData[key] = [];
//   });

//   // Prepare to collect ngmastDrugData
//   const ngmastDrugData = ngmast.map(mast => {
//     // Filter data for the current mast
//     const ngmastData = data.filter(x => x['NG-MAST TYPE'] === mast);
//     const totalCount = ngmastData.length;

//     // Calculate drug rule counts
//     const response = {
//       name: mast,
//       totalCount,
//       resistantCount: 0,
//       Pansusceptible: 0,
//     };

//     const drugClassResponse = { ...response };

//     // Iterate over drug rules to calculate counts
//     drugRulesNG.forEach(rule => {
//       const drugDataCount = ngmastData.filter(x => rule.values.includes(x[rule.columnID])).length;
//       response[rule.key] = drugDataCount;
//     });

//     // Calculate susceptible count
//     response.Pansusceptible = ngmastData.filter(x => x.Pansusceptible === '1').length;

//     // Update resistant count
//     response.resistantCount = response.totalCount - response.Pansusceptible;

//     // Create and push drugClass objects
//     Object.keys(drugClassesRulesNG).forEach(key => {
//       const drugClass = { ...drugClassResponse };
//       ngmastDrugClassesData[key].push(drugClass);
//     });

//     return response;
//   });

//   // Sort ngmastDrugData based on totalCount
//   ngmastDrugData.sort((a, b) => b.totalCount - a.totalCount);

//   // Sort and limit ngmastDrugClassesData
//   Object.keys(ngmastDrugClassesData).forEach(key => {
//     ngmastDrugClassesData[key].sort((a, b) => b.resistantCount - a.resistantCount).slice(0, 10);
//   });

//   return { ngmastDrugClassesData, ngmastDrugData };
// }

// Define KO_MDR and KO_HV arrays
// const KO_MDR = ['ST258', 'ST307', 'ST340', 'ST512', 'ST11', 'ST15'];
// const KO_HV = ['ST23', 'ST86', 'ST65', 'ST25'];

// Define getKODiversityData function
export function getKODiversityData({ data }) {
  // Add data validation
  if (!data || !Array.isArray(data) || data.length === 0) {
    console.warn('⚠️ [DEBUG] getKODiversityData: Invalid or empty data provided');
    return { K_locus: [], O_locus: [] };
  }

  // Initialize KODiversityData object
  const KODiversityData = {
    K_locus: [],
    O_locus: [],
  };

  // Function to calculate counts
  const calculateCounts = diversityData => {
    // // Add validation for diversityData
    // if (!Array.isArray(diversityData)) {
    //   console.warn('calculateCounts: diversityData is not an array');
    //   return { Carbapenems: 0, ESBL: 0, 'Aerobactin(iuc)': 0, rmpADC: 0, None: 0 };
    // }

    const counts = {
      // MDR: 0,
      // Hv: 0,
      Carbapenems: 0,
      ESBL: 0,
      'Aerobactin(iuc)': 0,
      rmpADC: 0,
      None: 0,
    };

    diversityData.forEach(x => {
      // if (KO_MDR.includes(x.GENOTYPE.toString())) counts.MDR++;
      // if (KO_HV.includes(x.GENOTYPE.toString())) counts.Hv++;
      if (x.Bla_Carb_acquired !== '-') counts.Carbapenems++;
      if (x.Bla_ESBL_acquired !== '-') counts.ESBL++;
      if (x.Aerobactin !== '-') counts['Aerobactin(iuc)']++;
      if (!['-', '-,-,-'].includes(x.RmpADC)) counts.rmpADC++;
      if (
        // !KO_MDR.includes(x.GENOTYPE.toString()) &&
        // !KO_HV.includes(x.GENOTYPE.toString()) &&
        x.Bla_Carb_acquired === '-' &&
        x.Bla_ESBL_acquired === '-' &&
        x.Aerobactin === '-' &&
        ['-', '-,-,-'].includes(x.RmpADC)
      ) {
        counts.None++;
      }
    });

    return counts;
  };

  // Iterate over KODiversityData keys
  Object.keys(KODiversityData).forEach(key => {
    // Get unique values for the key
    const values = [...new Set(data.map(x => x[key]))];

    // Calculate diversityData for each value
    const keyData = values.map(value => {
      const diversityData = data.filter(x => x[key] === value);
      const counts = calculateCounts(diversityData);

      // Return diversityData object
      return {
        name: value,
        count: diversityData.length,
        ...counts,
      };
    });

    // Filter out unknownData and add it to KODiversityData
    // Add validation to ensure name exists and is a string before calling includes
    // Filter out unknownData and add it to KODiversityData
    const unknownData = keyData.filter(x => x.name.includes('unknown'));
    const knownData = keyData.filter(x => !x.name.includes('unknown'));

    KODiversityData[key] = [
      ...knownData,
      {
        name: 'unknown',
        count: unknownData.reduce((total, obj) => obj.count + total, 0),
        ...Object.keys(unknownData[0] || {}).reduce((acc, key) => {
          if (key !== 'name' && key !== 'count') {
            acc[key] = unknownData.reduce((total, obj) => obj[key] + total, 0);
          }
          return acc;
        }, {}),
      },
    ];

    // Sort and limit KODiversityData
    KODiversityData[key].sort((a, b) => b.count - a.count);
    KODiversityData[key] = KODiversityData[key].slice(0, 20);
  });

  // Return KODiversityData
  return KODiversityData;
}

// Get top 50 highest items
const getUniqueValuesWithHighestCount = (data, key) => {
  // Step 1: Calculate the frequency of each unique value
  const countMap = data.reduce((acc, item) => {
    const value = getVariableValue(item, key);
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});

  // Step 2: Sort the unique values by their count in descending order
  const sortedByCount = Object.entries(countMap)
    .sort(([, countA], [, countB]) => countB - countA) // Sort by count in descending order
    .slice(0, 30); // Step 3: Get the top 50

  // Step 4: Return only the unique values, not their counts
  return sortedByCount.map(([value]) => value);
};

// Define getVariableValue function
function getVariableValue(dataItem, variable) {
  if (variable === 'COUNTRY_ONLY') {
    return getCountryDisplayName(dataItem[variable]);
  }

  return dataItem[variable];
}

// Define getConvergenceData function
export function getConvergenceData({ data, groupVariable, colourVariable }) {
  // Initialize convergenceData array and variablesCombinations and colourVariables arrays
  const convergenceData = [];
  let variablesCombinations = [];
  let colourVariables = [];

  // Function to get unique values
  // const getUniqueValues = (key) => [...new Set(data.map((x) => getVariableValue(x, key)))];

  // Define function for genotype or others
  const unique = getUniqueValuesWithHighestCount(data, groupVariable);

  // Check if groupVariable and colourVariable are the same
  if (groupVariable === colourVariable) {
    variablesCombinations = [...unique];
    colourVariables = [...unique];
  } else {
    // Get unique values for variablesCombinations and colourVariables
    // variablesCombinations = unique.flatMap((groupVal) =>
    //   getUniqueValues(colourVariable).map((colourVal) => `${groupVal} - ${colourVal}`),
    // );
    // colourVariables = getUniqueValues(colourVariable);
  }

  // Map combinations to data
  const combinationDataMap = variablesCombinations.reduce((acc, combination) => {
    const [groupVal, colourVal] = combination.split(' - ');

    acc[combination] = data.filter(x =>
      groupVariable === colourVariable
        ? getVariableValue(x, groupVariable)?.toString() === combination?.toString()
        : getVariableValue(x, groupVariable).toString() === groupVal.toString() &&
          getVariableValue(x, colourVariable).toString() === colourVal.toString(),
    );

    return acc;
  }, {});

  // Process each combination
  Object.keys(combinationDataMap).forEach(combination => {
    const combinedData = combinationDataMap[combination];
    const count = combinedData.length;

    if (count > 0) {
      const splitCombination = combination.split(' - ');
      const colorLabel = splitCombination.length > 1 ? splitCombination[1] : combination;
      const avgVirulenceScore = (
        combinedData.reduce((total, obj) => Number(obj.virulence_score) + total, 0) / count
      ).toFixed(2);
      const avgResistanceScore = (
        combinedData.reduce((total, obj) => Number(obj.num_resistance_classes) + total, 0) / count
      ).toFixed(2);

      convergenceData.push({
        name: combination,
        colorLabel,
        z: count,
        x: avgVirulenceScore,
        y: avgResistanceScore,
      });
    }
  });

  convergenceData.sort((a, b) => b.z - a.z);
  // Sort colourVariables based on the type of colourVariable
  colourVariables.sort((a, b) => (colourVariable === 'YEAR' ? b - a : a.localeCompare(b)));

  // Return convergenceData and colourVariables
  return { data: convergenceData, colourVariables };
}

// Define Replace function
function removeChars(genes) {
  return genes
    .map(gene => {
      // Trim whitespace first so "qnrB19" and " qnrB19" (split off "a; b")
      // do not become distinct heatmap columns for the same marker.
      const trimmed = String(gene ?? '').trim();
      if (trimmed.includes(':')) {
        return trimmed;
      }

      return trimmed
        .replace(/\..*$/, '') // Remove from . onward
        .replace(/[\^*?$]/g, ''); // Remove ^, *, ?, and $
    })
    .filter(Boolean);
}

function getKPDrugClassData({ drugKey, dataToFilter }) {
  const drugClass = {};
  const drug = drugRulesKP.concat(drugRulesKPOnlyMarkers).find(x => x.key === drugKey);
  const columnIDs = [...drug.columnIDs];
  const splitChar = ';';

  let resistantCount = 0;

  dataToFilter.forEach(x => {
    const columnsValues = columnIDs.map(id => x[id]).filter(val => val !== 'ND');

    // skip if all are "-"
    if (columnsValues.every(value => value === '-')) return;

    // skip if `every` flag requires no "-" allowed
    if ('every' in drug && columnsValues.some(value => value === '-')) return;

    const genes = removeChars(
      columnsValues
        .filter(val => val !== '-')
        .join(splitChar)
        .split(splitChar),
    );

    resistantCount++;
    genes.forEach(gene => {
      drugClass[gene] = (drugClass[gene] || 0) + 1;
    });
  });

  drugClass['None'] = dataToFilter.length - resistantCount;
  drugClass.resistantCount = resistantCount;

  return drugClass;
}

// S. aureus: population that the marker-composition breakdown (getMarkerDrugClassData)
// attributes genes over, and the totalCount denominator for the "AMR marker by
// genotype"/"AMR marker trends" plots. For drugs with defined markers (mecA-family
// etc.), phenotype-resistant records are further gated to those that also carry a
// known marker gene in Acquired/Variants — records that are phenotype-resistant
// but have no recognized marker are excluded from the composition view (they still
// count toward the plain phenotype-resistant totals computed elsewhere, e.g.
// drugStats/response[rule.key], which are intentionally left untouched by this).
// Used identically by getYearsData and getGenotypesData so the two plots agree.
function getSAMarkerGatedData(data, rule) {
  const phenotypeResistant = data.filter(x => rule.values.some(val => x[rule.columnID]?.toString() === val.toString()));

  const saMarkers = markerRulesSA[rule.key];
  const hasMarkersSA = saMarkers && (saMarkers.acquired.length > 0 || saMarkers.variants.length > 0);
  if (!hasMarkersSA) return phenotypeResistant;

  return phenotypeResistant.filter(x => {
    const acq = expandMarkers(x.Acquired);
    const vrt = expandMarkers(x.Variants);
    return saMarkers.acquired.some(g => acq.includes(g)) || saMarkers.variants.some(v => vrt.includes(v));
  });
}

// Parses the 'Acquired' and 'Variants' fields (semicolon-separated) and counts
// occurrences of each marker for the given drug, using the provided markerRules.
// Falls back to simple binary count if no markers are defined for the drug.
function getMarkerDrugClassData({ drugKey, dataToFilter, markerRules, fallbackDrugRules }) {
  const markers = markerRules[drugKey];
  if (!markers || (markers.acquired.length === 0 && markers.variants.length === 0)) {
    const rule = fallbackDrugRules.find(r => r.key === drugKey);
    if (rule) return getSimpleDrugClassData({ rule, dataToFilter });
    return { None: dataToFilter.length, resistantCount: 0 };
  }

  const { acquired: acquiredMarkers, variants: variantMarkers } = markers;
  const drugClass = {};
  let resistantCount = 0;

  dataToFilter.forEach(record => {
    const acquiredGenes = expandMarkers(record.Acquired);
    const variantsList = expandMarkers(record.Variants);

    let isResistant = false;

    acquiredMarkers.forEach(marker => {
      if (acquiredGenes.includes(marker)) {
        drugClass[marker] = (drugClass[marker] || 0) + 1;
        isResistant = true;
      }
    });

    variantMarkers.forEach(marker => {
      if (variantsList.includes(marker)) {
        drugClass[marker] = (drugClass[marker] || 0) + 1;
        isResistant = true;
      }
    });

    if (isResistant) resistantCount++;
  });

  drugClass['None'] = dataToFilter.length - resistantCount;
  drugClass['resistantCount'] = resistantCount;

  return drugClass;
}

function getECOLIDrugClassData({ drugKey, dataToFilter, organism }) {
  const drugClass = {};
  const splitChar = ';'; // genes are separated by "; " (e.g. "aadA2; aph(3'')-Ib")
  const drug = statKeysForOrganism(organism).find(x => x.name === drugKey);
  let resistantCount = 0;

  if (!drug) {
    console.warn(`Drug ${drugKey} not found in the stat keys for ${organism}`);
    return {};
  }

  // Handle computed combination drugs (Ciprofloxacin). The matcher is
  // organism-scoped: ecoli/shige/decoli use the reviewer's strict rule (gyrA/parC
  // + qnr, no aac(6')-Ib-cr); Salmonella keeps the prior broader matcher.
  //   CipNS         = ≥1 quinolone determinant
  //   CipR          = ≥2 such determinants (from different loci)
  //   Ciprofloxacin = ≥1 determinant (combined label, used by marker-oriented views)
  if (drug.computed) {
    if (drugKey === 'Ciprofloxacin') {
      // Marker-oriented aggregate: populate per-gene breakdown so
      // MarkerTrendsGraph, BubbleMarkersHeatmapGraph, and
      // BubbleGeographicGraph (determinant mode) have something to plot.
      dataToFilter.forEach(x => {
        const markers = extractQuinoloneMarkers(x['Quinolone'], organism);
        if (markers.length === 0) return;
        resistantCount++;
        markers.forEach(g => {
          drugClass[g] = (drugClass[g] || 0) + 1;
        });
      });
    } else if (drugKey === 'Ciprofloxacin NS') {
      resistantCount = dataToFilter.filter(x => countQuinoloneMarkers(x['Quinolone'], organism) >= 1).length;
    } else if (drugKey === 'Ciprofloxacin R') {
      resistantCount = dataToFilter.filter(x => countQuinoloneMarkers(x['Quinolone'], organism) >= 2).length;
    } else if (drugKey === SHIGE_XDR) {
      // Above the class count on purpose: SHIGE_XDR is the string 'XDR'.
      resistantCount = dataToFilter.filter(x => isShigellaXDR(x, organism)).length;
    } else if (drug.classCount) {
      // A category count has no determinants of its own, so this reports a
      // count with no gene breakdown.
      resistantCount =
        drugKey === 'XDR'
          ? dataToFilter.filter(x => isXDRByClassCount(x, organism)).length
          : dataToFilter.filter(x => isMDRByClassCount(x, organism)).length;
    }
    drugClass['None'] = dataToFilter.length - resistantCount;
    drugClass.resistantCount = resistantCount;
    return drugClass;
  }

  // Build gene-filter patterns so that pattern-based rules (e.g. Carbapenems,
  // ESBL, Macrolide) only report the genes that triggered the match, not
  // every gene in the source column.
  const genePatterns = drug.rules.filter(r => r.match).map(r => new RegExp(r.match));

  // Collect excludeGenes across all rules (e.g. glpT_E448K for Fosfomycin).
  const excludedGenes = new Set(drug.rules.flatMap(r => r.excludeGenes || []));

  dataToFilter.forEach(x => {
    if (!drugMatchesRules(x, drug)) return;
    resistantCount++;

    // Collect raw cell values from all relevant columns
    const cells = drug.rules
      .map(rule => x[rule.column])
      .filter(val => val != null && val !== '' && val !== '-' && val !== 'ND');

    if (cells.length === 0) return;

    // Split into individual genes
    let genes = removeChars(cells.join(splitChar).split(splitChar));

    // If this drug uses pattern matching, only keep genes that matched
    if (genePatterns.length > 0) {
      genes = genes.filter(g => genePatterns.some(re => re.test(g)));
    }

    if (excludedGenes.size > 0) {
      genes = genes.filter(g => !excludedGenes.has(g));
    }

    genes.forEach(gene => {
      drugClass[gene] = (drugClass[gene] || 0) + 1;
    });
  });

  drugClass['None'] = dataToFilter.length - resistantCount;
  drugClass.resistantCount = resistantCount;

  return drugClass;
}

function getSimpleDrugClassData({ rule, dataToFilter }) {
  let resistantCount = 0;
  dataToFilter.forEach(x => {
    if (rule.values.some(val => x[rule.columnID]?.toString() === val.toString())) {
      resistantCount++;
    }
  });
  return { None: dataToFilter.length - resistantCount, resistantCount };
}

function getDrugClassData({ columnID, dataToFilter, drugClassesRules }) {
  const drugClass = {};
  const genes = drugClassesRules[columnID];
  let resistantCount = 0;

  dataToFilter.forEach(x => {
    let anyResistanceGenePassed = false;
    genes.forEach(gene => {
      // Each gene has a set of rules that must ALL pass
      const rulePassed = gene.rules.every(rule => {
        // Use the correct column for each rule
        return x[rule.columnID]?.toString() === rule.value.toString();
      });

      if (rulePassed) {
        const name = gene.name;
        drugClass[name] = (drugClass[name] || 0) + 1;
        // Only resistance markers (susceptible !== true) count toward
        // resistantCount. ngono's drugClassesRulesNG includes a "None"
        // sentinel gene with susceptible: true that fires when every
        // resistance marker column is "0"; counting it here would make
        // resistantCount === dataToFilter.length for every record, which
        // broke the Radar Profile (every cell rendered as 100%).
        if (gene.susceptible !== true) {
          anyResistanceGenePassed = true;
        }
      }
    });

    if (anyResistanceGenePassed) {
      resistantCount++;
    }
  });

  drugClass['None'] = dataToFilter.length - resistantCount;
  drugClass.resistantCount = resistantCount;

  return drugClass;
}

//Get Year based on Local and Travel filter
export function getYears({ data, dataset }) {
  // Filter the data based on the dataset parameter
  const filteredData = data.filter(item => {
    if (dataset === 'All') {
      return true;
    } else {
      return item.TRAVEL.toLowerCase() === dataset.toLowerCase();
    }
  });

  // Extract the unique and sorted dates from the filtered data
  const dates = Array.from(new Set(filteredData.map(item => item.DATE))).sort();

  return dates;
}
