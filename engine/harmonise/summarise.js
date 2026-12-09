/**
 * Summarise harmonised rows for the review screen.
 *
 * The harmonisation stage summarises a whole download; the dry run summarises
 * each catalogued collection separately, because a curator reviewing ``shige``
 * wants that collection's exclusions, not the E. coli database's. Both go
 * through here so the two figures are produced the same way — the numbers sit
 * side by side on the page, and a second implementation would drift.
 *
 * Reads only the columns harmonisation derives (``'dashboard view'``,
 * ``amrnet_exclusions``, ``year``, ``COUNTRY_ONLY``), never upstream columns,
 * so it needs no column map.
 */

import { AMRNET_FIELDS } from './columns.js';
import { CANONICAL, DASHBOARD_VIEW } from '../../shared/fieldNames.js';

/**
 * Count rows by a key, most common first.
 *
 * Rows whose key is null or empty are left out: an unknown country is not a
 * country, and showing it as a blank row invites it being read as a total.
 *
 * @param {object[]} rows Rows to count.
 * @param {(row: object) => unknown} pick Key for a row.
 * @param {string} keyName Property name for the key in the result.
 * @returns {object[]} ``{ [keyName], count }``, descending by count.
 */
export function tally(rows, pick, keyName) {
  const counts = new Map();
  for (const row of rows) {
    const key = pick(row);
    if (key === null || key === '') continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ [keyName]: key, count }))
    .sort((a, b) => b.count - a.count || String(a[keyName]).localeCompare(String(b[keyName])));
}

/**
 * Whether harmonisation marked a row for exclusion.
 *
 * @param {object} row Harmonised row.
 * @returns {boolean} True when the dashboard must not show it.
 */
export function isExcluded(row) {
  return row[CANONICAL.dashboardView] === DASHBOARD_VIEW.exclude;
}

/**
 * Counts and breakdowns for a set of harmonised rows.
 *
 * Country and year cover the included rows only. An excluded genome is not
 * published, so counting it in a per-country figure would describe a map the
 * dashboard will not draw.
 *
 * @param {object[]} rows Harmonised rows.
 * @param {{id: string, label: string}[]} validators Rules that ran, for labels
 *   and for the order rules are reported in when counts tie.
 * @returns {object} ``total``, ``included``, ``excluded``, ``exclusions``,
 *   ``byCountry``, ``byYear``.
 */
export function summarise(rows, validators = []) {
  const included = rows.filter(row => !isExcluded(row));

  const counts = new Map(validators.map(rule => [rule.id, 0]));
  for (const row of rows) {
    for (const failure of row.amrnet_exclusions ?? []) {
      // A rule that is not in `validators` still gets counted: an exclusion
      // recorded by an earlier version of the rules must not vanish from a
      // report just because the rule was since renamed.
      counts.set(failure.id, (counts.get(failure.id) || 0) + 1);
    }
  }

  const labels = new Map(validators.map(rule => [rule.id, rule.label]));
  for (const row of rows) {
    for (const failure of row.amrnet_exclusions ?? []) {
      if (!labels.has(failure.id) && failure.label) labels.set(failure.id, failure.label);
    }
  }

  return {
    total: rows.length,
    included: included.length,
    excluded: rows.length - included.length,
    exclusions: [...counts.entries()]
      .map(([id, count]) => ({ id, label: labels.get(id) ?? id, count }))
      .filter(entry => entry.count > 0)
      .sort((a, b) => b.count - a.count),
    byCountry: tally(included, row => row[AMRNET_FIELDS.country], 'country'),
    byYear: tally(included, row => row.year, 'year').sort((a, b) => a.year - b.year),
  };
}
