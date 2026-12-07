/**
 * Invented numbers for the curation dashboard mock-up.
 *
 * Nothing here is real. The shape is the point: it is what the ingestion
 * engine would have to supply for this page to work, so treat it as a draft
 * contract rather than as data.
 *
 * Where the numbers would actually come from:
 *   live / publishedAt / publishedBy / version  -> the live amrnetdb_<organism> collection
 *   upstream / checkedAt                        -> the scheduled upstream count job
 *   ready / excluded / exclusions               -> a harmonisation dry run
 *   impact                                      -> comparing the dry run to the live collection
 *   versions                                    -> the release history behind rollback
 */

export const CHECK_SCHEDULE = 'Upstream checks run on the 1st of each month.';
export const LAST_SCHEDULED_CHECK = '1 December 2025, 03:00 UTC';

export const mockOrganisms = [
  {
    value: 'kpneumo',
    italicName: 'Klebsiella pneumoniae',
    suffix: '',
    source: 'Pathogenwatch',
    live: 14232,
    publishedAt: '12 November 2025',
    publishedBy: 'Kat Hol',
    version: 18,
    upstream: 14891,
    checkedAt: '2 hours ago',
    ready: 604,
    excluded: 55,
    exclusions: [
      { rule: 'Country name blank or unresolved', count: 31 },
      { rule: 'Collection date invalid', count: 14 },
      { rule: 'MLST blank', count: 7 },
      { rule: 'Duplicate sample accession', count: 3 },
    ],
    topCountries: [
      { country: 'India', count: 182 },
      { country: 'Nigeria', count: 97 },
      { country: 'Viet Nam', count: 76 },
      { country: 'Brazil', count: 54 },
      { country: 'Italy', count: 41 },
    ],
    years: [
      { year: '2023', count: 118 },
      { year: '2024', count: 309 },
      { year: '2025', count: 232 },
    ],
    impact: [
      { label: 'Carbapenem resistance', from: '18.4%', to: '19.1%' },
      { label: 'ESBL', from: '46.2%', to: '46.0%' },
      { label: 'Sublineages represented', from: '412', to: '419' },
    ],
    versions: [
      { version: 18, date: '12 Nov 2025', genomes: 14232, by: 'Kat Hol', live: true },
      { version: 17, date: '9 Oct 2025', genomes: 13980, by: 'Kat Hol', live: false },
      { version: 16, date: '11 Sep 2025', genomes: 13744, by: 'Louise Cerdeira', live: false },
    ],
  },
  {
    value: 'styphi',
    italicName: 'Salmonella',
    suffix: ' Typhi',
    source: 'Pathogenwatch',
    live: 13109,
    publishedAt: '28 November 2025',
    publishedBy: 'Zoe Dyson',
    version: 24,
    upstream: 13109,
    checkedAt: '2 hours ago',
    ready: 0,
    excluded: 0,
    exclusions: [],
    topCountries: [],
    years: [],
    impact: [],
    versions: [
      { version: 24, date: '28 Nov 2025', genomes: 13109, by: 'Zoe Dyson', live: true },
      { version: 23, date: '30 Oct 2025', genomes: 12864, by: 'Zoe Dyson', live: false },
      { version: 22, date: '2 Oct 2025', genomes: 12610, by: 'Zoe Dyson', live: false },
    ],
  },
  {
    value: 'senterica',
    italicName: 'Salmonella enterica',
    suffix: ' (non-typhoidal)',
    source: 'Enterobase',
    live: 329104,
    publishedAt: '14 October 2025',
    publishedBy: 'Zoe Dyson',
    version: 11,
    upstream: 341778,
    checkedAt: '2 hours ago',
    ready: 9842,
    excluded: 2832,
    exclusions: [
      { rule: 'Country name blank or unresolved', count: 1604 },
      { rule: 'Collection date invalid', count: 611 },
      { rule: 'SISTR1 serovar invalid (-ve, NA, ND, -:-:-)', count: 398 },
      { rule: 'MLST_Achtman blank', count: 142 },
      { rule: 'Duplicate sample accession', count: 77 },
    ],
    topCountries: [
      { country: 'United States', count: 4120 },
      { country: 'United Kingdom', count: 1877 },
      { country: 'Germany', count: 902 },
      { country: 'Australia', count: 611 },
      { country: 'Denmark', count: 408 },
    ],
    years: [
      { year: '2023', count: 2210 },
      { year: '2024', count: 4396 },
      { year: '2025', count: 3236 },
    ],
    impact: [
      { label: 'Fluoroquinolone resistance', from: '11.8%', to: '12.4%' },
      { label: 'MDR', from: '7.1%', to: '7.0%' },
      { label: 'Serovars represented', from: '1,284', to: '1,301' },
    ],
    versions: [
      { version: 11, date: '14 Oct 2025', genomes: 329104, by: 'Zoe Dyson', live: true },
      { version: 10, date: '2 Sep 2025', genomes: 318455, by: 'Zoe Dyson', live: false },
      { version: 9, date: '28 Jul 2025', genomes: 309870, by: 'Louise Cerdeira', live: false },
    ],
  },
  {
    value: 'ngono',
    italicName: 'Neisseria gonorrhoeae',
    suffix: '',
    source: 'Pathogenwatch',
    live: 31540,
    publishedAt: '3 November 2025',
    publishedBy: 'Mary Maranga',
    version: 9,
    upstream: 31984,
    checkedAt: '2 hours ago',
    ready: 401,
    excluded: 43,
    exclusions: [
      { rule: 'Country name blank or unresolved', count: 28 },
      { rule: 'Collection date invalid', count: 11 },
      { rule: 'MLST blank', count: 4 },
    ],
    topCountries: [
      { country: 'United Kingdom', count: 151 },
      { country: 'United States', count: 96 },
      { country: 'Australia', count: 72 },
      { country: 'Kenya', count: 44 },
      { country: 'Japan', count: 38 },
    ],
    years: [
      { year: '2023', count: 92 },
      { year: '2024', count: 184 },
      { year: '2025', count: 125 },
    ],
    impact: [
      { label: 'Azithromycin resistance', from: '4.9%', to: '5.3%' },
      { label: 'Ceftriaxone resistance', from: '0.21%', to: '0.22%' },
      { label: 'Lineages represented', from: '96', to: '98' },
    ],
    versions: [
      { version: 9, date: '3 Nov 2025', genomes: 31540, by: 'Mary Maranga', live: true },
      { version: 8, date: '1 Oct 2025', genomes: 31102, by: 'Mary Maranga', live: false },
      { version: 7, date: '3 Sep 2025', genomes: 30788, by: 'Mary Maranga', live: false },
    ],
  },
];

export const mockByOrganism = Object.fromEntries(mockOrganisms.map(entry => [entry.value, entry]));
