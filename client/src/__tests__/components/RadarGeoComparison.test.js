/**
 * @fileoverview Regression guard for the Radar profile / geographic-comparison plots.
 *
 * These plots compare countries and regions against each other, so the data they
 * are fed must NOT shrink when the global country/region filter is set. Dashboard.js
 * feeds them `filterData(...).data` (time / dataset / lineage filters only), and
 * restricts to the selected country only for the summary plots. If `filterData().data`
 * ever starts honouring actualCountry / actualRegion, the radar collapses to one
 * country again.
 * @jest-environment jsdom
 */

import { filterData, getDrugsCountriesData } from '../../components/Dashboard/filters';

// getDrugsCountriesData only reports a country once it has at least 10 genomes.
// sul_any is the S. Typhi 'Sulfonamides' column; '1' means resistant.
const genomesFor = (country, year) =>
  Array.from({ length: 10 }, () => ({ GENOTYPE: '4.3.1', DATE: year, COUNTRY_ONLY: country, sul_any: '1' }));

const rows = [...genomesFor('India', 2020), ...genomesFor('Kenya', 2020), ...genomesFor('Nepal', 2021)];

const economicRegions = {
  'Southern Asia': ['India', 'Nepal'],
  'Eastern Africa': ['Kenya'],
};

const baseArgs = {
  data: rows,
  dataset: 'All',
  datasetKP: 'All',
  datasetSA: 'All',
  actualTimeInitial: 2020,
  actualTimeFinal: 2021,
  organism: 'styphi',
  selectedLineages: [],
  economicRegions,
};

describe('Radar / geographic-comparison input', () => {
  const unfiltered = filterData({ ...baseArgs, actualCountry: 'All', actualRegion: 'All' });

  test('filterData().data keeps every country when a country is selected', () => {
    const result = filterData({ ...baseArgs, actualCountry: 'India', actualRegion: 'Southern Asia' });

    expect(result.data).toHaveLength(rows.length);
    expect(new Set(result.data.map(x => x.COUNTRY_ONLY))).toEqual(new Set(['India', 'Kenya', 'Nepal']));
  });

  test('filterData().data keeps every country when only a region is selected', () => {
    const result = filterData({ ...baseArgs, actualCountry: 'All', actualRegion: 'Eastern Africa' });

    expect(result.data).toEqual(unfiltered.data);
  });

  test('the selected country only changes the counts, not the data', () => {
    const result = filterData({ ...baseArgs, actualCountry: 'India', actualRegion: 'Southern Asia' });

    expect(result.genomesCount).toBe(10); // summary plots still see just India
    expect(result.data).toEqual(unfiltered.data); // comparison plots see everyone
  });

  test('per-country radar data covers all countries after a country is selected', () => {
    const { data } = filterData({ ...baseArgs, actualCountry: 'India', actualRegion: 'Southern Asia' });
    const { drugsData } = getDrugsCountriesData({
      data,
      items: ['India', 'Kenya', 'Nepal'],
      organism: 'styphi',
    });

    const countriesWithData = new Set(drugsData.Sulfonamides.map(entry => entry.name));
    expect([...countriesWithData].sort()).toEqual(['India', 'Kenya', 'Nepal']);
  });
});
