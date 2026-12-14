#!/usr/bin/env node
/**
 * Build the country reference data the 'AMR Vaccine' panel needs, from the
 * official sources, so nothing in the panel is hard-coded from memory.
 *
 * Outputs client/src/data/countryVaccineContext.json:
 *   { meta: {...sources, retrieved...}, countries: { ISO3: {...} } }
 *
 * Per country:
 *   name          World Bank short name
 *   iso2, iso3    codes, for joining
 *   incomeGroup   World Bank income classification (HIC/UMC/LMC/LIC)
 *   region        World Bank region
 *   pcvIntroYear  first year WHO's vaccine-introduction register records PCV
 *                 in the national schedule, or null
 *   pcvIntroBeforeRegister
 *                 true when the register already says "introduced" in its very
 *                 first year, so the real year is earlier than pcvIntroYear
 *   pcv3Coverage  { year: % } WUENIC coverage series
 *
 * Introduction year comes from WHO's own introduction register, NOT from the
 * coverage series. Deriving it from first non-zero coverage is wrong: WUENIC
 * reports 0 for the United Kingdom in 2008-2009 although it introduced PCV7 in
 * 2006, and never reports Czechia at all. Coverage tells you how well a
 * programme runs, not when it began.
 *
 * Sources (all free to reuse with attribution):
 *   World Bank country classifications by income level — CC BY 4.0
 *     https://api.worldbank.org/v2/country
 *   WHO Immunization Data (WIISE), vaccine introduction register
 *     https://immunizationdata.who.int/global?topic=Vaccine-introduction
 *   WHO Global Health Observatory, indicator PCV3: "Pneumococcal conjugate
 *   second or third-dose vaccines (PCVc) immunization coverage by the locally
 *   recommended age (%) (WUENIC)"
 *     https://ghoapi.azureedge.net/api/PCV3
 *
 * Run: node scripts/build-country-vaccine-context.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

const WB_URL = 'https://api.worldbank.org/v2/country?format=json&per_page=400';
const GHO_URL = 'https://ghoapi.azureedge.net/api/PCV3';
const WHO_INTRO_URL =
  'https://srhdpeuwpubsa-geecgzbpd5h0fueu.z01.azurefd.net/whdh/WIISE/export/vaccine-introduction-data.xlsx';
const PCV_DESCRIPTION = 'PCV (Pneumococcal conjugate vaccine)';
const OUT = path.resolve('client/src/data/countryVaccineContext.json');

// A generic client name: never identify the user to an external service.
const headers = { 'User-Agent': 'AMRnet-data-build' };

async function getJSON(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return response.json();
}

console.log('Fetching World Bank country classifications…');
const wb = await getJSON(WB_URL);
const wbRows = (wb[1] ?? []).filter(row => row.region && row.region.value !== 'Aggregates');
console.log(`  ${wbRows.length} countries`);

/**
 * Minimal XLSX reader: enough for WHO's flat export (one sheet, shared
 * strings, no formulas). Avoids adding a spreadsheet dependency for one file.
 */
function readXlsxRows(buffer) {
  const files = unzipSync(new Uint8Array(buffer));
  const sharedXml = files['xl/sharedStrings.xml'] ? strFromU8(files['xl/sharedStrings.xml']) : '';
  const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match =>
    match[1].replace(/<[^>]+>/g, ''),
  );
  const sheetName = Object.keys(files).find(name => /^xl\/worksheets\/sheet1\.xml$/.test(name));
  const sheetXml = strFromU8(files[sheetName]);
  return [...sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(rowMatch =>
    // Capture the cell's attributes and its body separately: attribute order
    // is not fixed, so t="s" has to be looked for in the whole attribute list.
    [...rowMatch[1].matchAll(/<c([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(cell => {
      const attributes = cell[1] ?? '';
      const body = cell[2] ?? '';
      const value = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      if (value === undefined || value === '') {
        // An inline string carries its text in <is><t>…</t></is>.
        return body.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '';
      }
      return /\bt="s"/.test(attributes) ? (shared[Number(value)] ?? '') : value;
    }),
  );
}

console.log('Fetching the WHO vaccine-introduction register…');
const introResponse = await fetch(WHO_INTRO_URL, { headers });
if (!introResponse.ok) throw new Error(`${WHO_INTRO_URL} -> HTTP ${introResponse.status}`);
const introRows = readXlsxRows(await introResponse.arrayBuffer());
const header = introRows[0].map(cell => cell.toString().trim().toUpperCase());
const col = name => header.indexOf(name);
const [iIso, iYear, iDescription, iIntro] = [
  col('ISO_3_CODE'),
  col('YEAR'),
  col('DESCRIPTION'),
  col('INTRO'),
];
if ([iIso, iYear, iDescription, iIntro].some(index => index < 0)) {
  throw new Error(`Unexpected columns in the WHO export: ${header.join(', ')}`);
}

const introByIso3 = {};
let registerFirstYear = Infinity;
introRows.slice(1).forEach(row => {
  if (row[iDescription] !== PCV_DESCRIPTION) return;
  const year = Number(row[iYear]);
  if (!Number.isFinite(year)) return;
  registerFirstYear = Math.min(registerFirstYear, year);
  if (!/^yes$/i.test((row[iIntro] ?? '').toString().trim())) return;
  const iso3 = row[iIso];
  if (!introByIso3[iso3] || year < introByIso3[iso3]) introByIso3[iso3] = year;
});
console.log(`  ${Object.keys(introByIso3).length} countries with PCV introduced (register from ${registerFirstYear})`);

console.log('Fetching WHO GHO PCV3 coverage…');
const gho = await getJSON(GHO_URL);
const ghoRows = (gho.value ?? []).filter(row => row.SpatialDimType === 'COUNTRY' && row.TimeDim);
console.log(`  ${ghoRows.length} country-year observations`);

const seriesByIso3 = {};
ghoRows.forEach(row => {
  const value = row.NumericValue;
  if (value === null || value === undefined) return;
  (seriesByIso3[row.SpatialDim] ??= {})[row.TimeDim] = value;
});

const firstSeriesYear = Math.min(...ghoRows.map(row => row.TimeDim));

const countries = {};
let withIntro = 0;
let beforeRegister = 0;

wbRows.forEach(row => {
  const iso3 = row.id;
  const pcvIntroYear = introByIso3[iso3] ?? null;
  if (pcvIntroYear) withIntro += 1;
  // The register's first year says "already introduced", so the real year is
  // earlier and must not be reported as this one.
  const pcvIntroBeforeRegister = pcvIntroYear === registerFirstYear;
  if (pcvIntroBeforeRegister) beforeRegister += 1;

  countries[iso3] = {
    name: row.name,
    iso2: row.iso2Code,
    iso3,
    incomeGroup: row.incomeLevel?.id ?? null,
    incomeGroupLabel: row.incomeLevel?.value ?? null,
    region: row.region?.value?.trim() ?? null,
    pcvIntroYear,
    pcvIntroBeforeRegister,
    pcv3Coverage: seriesByIso3[iso3] ?? null,
  };
});

const output = {
  meta: {
    retrieved: new Date().toISOString().slice(0, 10),
    firstSeriesYear,
    registerFirstYear,
    sources: [
      {
        id: 'whoVaccineIntroduction',
        label: 'WHO Immunization Data (WIISE), vaccine introduction register',
        url: 'https://immunizationdata.who.int/global?topic=Vaccine-introduction',
        api: WHO_INTRO_URL,
        licence: 'WHO terms of use; attribution required',
      },
      {
        id: 'worldBankIncome',
        label: 'World Bank country classifications by income level',
        url: 'https://datahelpdesk.worldbank.org/knowledgebase/articles/906519',
        api: WB_URL,
        licence: 'CC BY 4.0',
      },
      {
        id: 'whoPcv3',
        label:
          'WHO Global Health Observatory, PCV3: pneumococcal conjugate second or third-dose vaccine coverage (WUENIC)',
        url: 'https://www.who.int/data/gho/data/indicators/indicator-details/GHO/pneumococcal-conjugate-vaccines-(pcv3)-immunization-coverage-among-1-year-olds-(-)',
        api: GHO_URL,
        licence: 'CC BY-NC-SA 3.0 IGO',
      },
    ],
    note:
      "Introduction year comes from WHO's vaccine-introduction register, not from the coverage series: WUENIC reports zero coverage for several countries that had already introduced PCV. Countries flagged pcvIntroBeforeRegister were already recorded as introduced in the register's first year, so their true year is earlier.",
  },
  countries,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(output, null, 1)}\n`);

console.log(`\nWrote ${OUT}`);
console.log(`  ${Object.keys(countries).length} countries`);
console.log(`  ${withIntro} with a PCV introduction year`);
console.log(`  ${beforeRegister} already introduced when the register begins (${registerFirstYear})`);
