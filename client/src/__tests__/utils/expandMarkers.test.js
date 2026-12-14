/**
 * @fileoverview Tests for expandMarkers, which recovers PAARSNP's compound
 * determinant calls.
 *
 * PAARSNP writes two substitutions in one gene as a single token,
 * 'gyrA_S84L/S85P'. The marker rules list substitutions one at a time, so an
 * exact comparison matched none of them and the genome was dropped from the
 * determinant composition view. Measured on the published collections: 6,827
 * S. aureus variant occurrences and 63 S. pneumoniae ones.
 */

import { expandMarkers } from '../../util/resistance';
import { markerRulesSA, markerRulesSP } from '../../util/drugClassesRules';

describe('expandMarkers', () => {
  it('splits a compound substitution and re-attaches the gene', () => {
    expect(expandMarkers('gyrA_S84L/S85P')).toEqual(['gyrA_S84L/S85P', 'gyrA_S84L', 'gyrA_S85P']);
  });

  it('keeps the compound token as well, so a rule spelling it out still matches', () => {
    expect(expandMarkers('grlA_S80F/E84K')).toContain('grlA_S80F/E84K');
  });

  it('leaves a plain determinant alone', () => {
    // The example from the data: nothing here has a slash.
    expect(expandMarkers("cat_pC194,ermB,aph_3'_III_1,tetM_12")).toEqual([
      'cat_pC194',
      'ermB',
      "aph_3'_III_1",
      'tetM_12',
    ]);
  });

  it('does not treat a hyphen as a compound', () => {
    // 'folP_aa_insert_57-70' is one determinant, the commonest S. pneumoniae
    // variant at 31,444 genomes. Splitting it would be wrong.
    expect(expandMarkers('folA_I100L,folP_aa_insert_57-70')).toEqual(['folA_I100L', 'folP_aa_insert_57-70']);
  });

  it('handles an empty or missing field', () => {
    expect(expandMarkers('')).toEqual([]);
    expect(expandMarkers(null)).toEqual([]);
    expect(expandMarkers(undefined)).toEqual([]);
  });

  it('expands the compounds the rules already know, for S. aureus', () => {
    const known = new Set();
    Object.values(markerRulesSA).forEach(r => (r.variants || []).forEach(v => known.add(v)));
    // Every compound measured in the data except the dfrB ones, which are
    // trimethoprim and not a drug the S. aureus dashboard offers.
    for (const compound of [
      'gyrA_S84L/S85P',
      'grlA_S80F/E84K',
      'gyrA_S84L/E88K',
      'grlA_S80Y/E84K',
      'fusA_P404L/L461K',
      'rpoB_A477T/H481N',
    ]) {
      const parts = expandMarkers(compound).filter(t => t !== compound);
      expect(parts).toHaveLength(2);
      parts.forEach(p => expect(known.has(p)).toBe(true));
    }
  });

  it("matches S. pneumoniae's Kanamycin gene as the data spells it", () => {
    // The rule said 'aph_3prime_III_1'; the data says "aph_3'_III_1", so 498
    // genomes carrying the gene matched nothing.
    expect(markerRulesSP.Kanamycin.acquired).toContain("aph_3'_III_1");
  });
});
