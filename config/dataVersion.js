/**
 * The version stamp every published genome carries.
 *
 * A genome, the artifact it came from, the dry run that reviewed it and the
 * release record that published it all carry the same stamp. That is what
 * makes a bad update debuggable: when a figure on the dashboard looks wrong,
 * the version on the document names the run that wrote it, and the release
 * record names the artifact that run read.
 *
 * The published collections are not all on the same version today — styphi,
 * kpneumo and ngono are on 1.1.0, the Enterobase five and strepneumo on 1.1.4,
 * and saureus carries no version at all. A collection takes CURRENT the first
 * time the engine publishes it.
 *
 * .. note::
 *
 *    ``amrnetdb_date`` is stored as ``DD/MM/YYYY`` text, not as a date, in
 *    every collection that has it. Keep writing it that way: changing the type
 *    would break the readers that compare it as a string, and the format is
 *    unambiguous here because nothing parses it as US order.
 */

/**
 * The version the engine stamps on everything it publishes.
 *
 * Raise the minor when the harmonisation or catalogue rules change what a
 * published document contains, so two collections that disagree can be told
 * apart by their stamp rather than by their date.
 */
export const CURRENT = '1.2.0';

/**
 * Format a date the way the collections already store it.
 *
 * @param {Date} [date] Date to format; defaults to now.
 * @returns {string} e.g. '08/12/2026'.
 */
export function formatDbDate(date = new Date()) {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

/**
 * The stamp for one run.
 *
 * @param {object} [options] Options.
 * @param {string} [options.version] Version to stamp; defaults to CURRENT.
 * @param {Date} [options.date] Run date, injectable for tests.
 * @returns {{amrnet_version: string, amrnetdb_version: string, amrnetdb_date: string}} Stamp.
 */
export function versionStamp({ version = CURRENT, date } = {}) {
  return {
    amrnet_version: version,
    amrnetdb_version: version,
    amrnetdb_date: formatDbDate(date),
  };
}
