// The date filter for the dashboard aggregations.
//
// It lives apart from aggregations.js for the same reason scripts/indexes.js
// lives apart from create-indexes.js: importing aggregations.js pulls in
// config/db.js, which needs a database configured, so a test could not reach
// this function there.

/**
 * A year range on DATE that an index can serve.
 *
 * DATE is an integer in every collection but styphi, which holds year strings
 * (all 14,100 of them), and MongoDB does not compare across BSON types:
 * `{ DATE: { $gte: 2015 } }` matches nothing in styphi and
 * `{ DATE: { $gte: '2015' } }` nothing in the others. Both are offered, so the
 * collection's own keys fall in whichever branch fits; each branch is an index
 * range on `dash_date`, leaving the match covered either way.
 *
 * This replaced a `$convert` inside `$expr`, which was correct but unindexable:
 * measured on dev on 17 December 2026, senterica examined all 522,199 keys and
 * all 522,199 documents in 2,536 ms, where this examines 175,570 keys and no
 * documents in 355 ms for the same 175,570 rows; ecoli 1,676 ms to 146 ms. Row
 * counts were compared across all eight collections and all three filter
 * shapes (from, to, both) and are identical in all twenty-four.
 *
 * Comparing year strings lexicographically is safe only because they are all
 * four digits; '-' sorts below '2015' and so falls outside any range bounded by
 * years. A document with no DATE matches neither branch, where the old
 * `onNull: 0` placed it below every lower bound -- both keep it off the
 * dashboard, and every such row is marked 'exclude' anyway.
 *
 * @param {number|null} from Earliest year, or null for no lower bound.
 * @param {number|null} to Latest year, or null for no upper bound.
 * @returns {object} A `$match` fragment to merge into the match document.
 */
export function dateRange(from, to) {
  const asNumber = {};
  const asString = {};
  if (from !== null) {
    asNumber.$gte = from;
    asString.$gte = String(from);
  }
  if (to !== null) {
    asNumber.$lte = to;
    asString.$lte = String(to);
  }
  return { $or: [{ DATE: asNumber }, { DATE: asString }] };
}
