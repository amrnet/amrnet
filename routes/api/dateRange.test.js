import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dateRange } from './dateRange.js';

describe('dateRange', () => {
  it('bounds both BSON types when given both ends', () => {
    assert.deepEqual(dateRange(2015, 2020), {
      $or: [{ DATE: { $gte: 2015, $lte: 2020 } }, { DATE: { $gte: '2015', $lte: '2020' } }],
    });
  });

  it('leaves the upper bound open when there is no end year', () => {
    assert.deepEqual(dateRange(2015, null), {
      $or: [{ DATE: { $gte: 2015 } }, { DATE: { $gte: '2015' } }],
    });
  });

  it('leaves the lower bound open when there is no start year', () => {
    assert.deepEqual(dateRange(null, 2020), {
      $or: [{ DATE: { $lte: 2020 } }, { DATE: { $lte: '2020' } }],
    });
  });

  it('keeps the string bound four digits, so it sorts as a year', () => {
    // Lexicographic comparison is only correct while every value is YYYY.
    // A bound rendered as '15' would place '2015' above it and match everything.
    for (const year of [1900, 2015, 2026]) {
      const [, stringBranch] = dateRange(year, year).$or;
      assert.equal(stringBranch.DATE.$gte, String(year));
      assert.equal(stringBranch.DATE.$gte.length, 4);
    }
  });

  it("excludes '-', the no-date marker, from a range bounded by years", () => {
    // 77 styphi documents carry '-'. '-' is 0x2D, below '0'-'9', so it sorts
    // under any four-digit year and falls outside a lower-bounded range.
    const { $gte } = dateRange(2015, 2020).$or[1].DATE;
    assert.ok('-' < $gte, "'-' must sort below the lower bound");
  });

  it('asks for nothing when both ends are null', () => {
    // buildMatchStage never calls it this way, but an empty {} on each branch
    // would match every document rather than none, so it is worth pinning.
    assert.deepEqual(dateRange(null, null), { $or: [{ DATE: {} }, { DATE: {} }] });
  });
});
