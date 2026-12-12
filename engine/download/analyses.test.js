/**
 * Tests for reading a genome report into the analysis rows AMRnet publishes.
 *
 * The reports here are real: each is the extracted form of a report fetched
 * from Pathogenwatch on 8 December 2026, trimmed to the sections the test is
 * about but otherwise unaltered — the same drug classes in the same order,
 * the same repeated keys, the same wording. Several of the tests exist
 * because a live report proved pf-webspyder's parser wrong, and each of those
 * says which genome it came from.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANALYSES,
  genomeRow,
  missingSections,
  parseAnalyses,
  parseCgmlst,
  parseGenotyphi,
  parseKaptive,
  parseKleborate,
  parseMetrics,
  parseMlst,
  parseNgstar,
  parsePaarsnp,
  parsePaarsnpSnpsGenes,
  parsePlasmidfinder,
  parsePoppunk,
  parseSerotype,
  parseSpeciator,
  parseSpnPbpAmr,
  resistanceFlag,
} from './analyses.js';

const GENOME = { uuid: 'wmKZp3S3biZS9BKEWXquV2', name: 'SAMN23798746' };

/** A table, written as the extracted form holds it. */
const table = (headers, rows) => ({ headers, rows });

/**
 * SAMN23798746, a K. pneumoniae that failed QC and carries an ESBL, a
 * chromosomal SHV and fluoroquinolone mutations alongside acquired genes.
 */
const KPNEUMO = {
  Metadata: {
    pairs: [
      ['Date', '2017-10'],
      ['ENA Tax ID', '1280'],
      ['Country', 'US'],
    ],
  },
  Typing: {
    subsections: [
      {
        title: 'MLST - Multilocus sequence typing',
        pairs: [['Sequence type', '392']],
        tables: [table(['gapA', 'infB', 'mdh', 'pgi', 'phoE', 'rpoB', 'tonB'], [['3', '4', '6', '1', '7', '4', '40']])],
      },
      {
        title: 'Core (cgMLST) lineage',
        note: 'The Pasteur Institute',
        pairs: [
          ['Sublineage', '147'],
          ['Clonal group', '147'],
          ['LIN code', '0_0_197_0_25_0_53_0_0_0'],
          ['Core genome sequence type', '71209'],
        ],
      },
      {
        title: 'Capsule (K) and O serotype predictions',
        note: 'Kaptive',
        pairs: [
          ['K locus', 'KL27'],
          ['Predicted capsule type', 'K27'],
          ['Confidence', 'Typeable'],
          ['O locus', 'OL4'],
          ['Predicted O type', 'O4'],
          ['Confidence', 'Untypeable'],
        ],
      },
    ],
  },
  AMR: {
    subsections: [
      {
        title: 'Kleborate AMR',
        note: 'Kleborate',
        tables: [
          table(
            ['Drug/Class', 'Resistance Determinants'],
            [
              ['Aminoglycosides', "aac(3)-IIa, strB, strA, ant(4')-Ib, aac(6')-Ib-cr"],
              ['Carbapenems', 'None found'],
              ['Cephalosporins (3rd gen.)', 'CTX-M-15'],
              ['Cephalosporins (3rd gen.) + β-lactamase inhibitors', 'None found'],
              ['Colistin', 'mgrb:c.A73del'],
              ['Fluoroquinolones', "norA, qnrB1, aac(6')-Ib-cr, GyrA:p.Ser83Ile, ParC:p.Ser80Ile"],
              ['Fosfomycin', 'None found'],
              ['Penicillins', 'OXA-1, PC1-6 (homolog), CTX-M-15, SHV-11'],
              ['Penicillins + β-lactamase inhibitors', 'None found'],
              ['Phenicols', 'None found'],
              ['Sulfonamides', 'sul2'],
              ['Tetracycline', 'tet(K), tet(38) (homolog), tet(A)'],
              ['Tigecycline', 'None found'],
              ['Trimethoprim', 'dfrA14 (homolog)'],
            ],
          ),
        ],
      },
    ],
  },
  'Plasmid Inc Types': {
    tables: [
      table(
        ['Contig Inc Type', 'Inc match', '% Identity', '% Coverage'],
        [
          ['IncFII(K)', 'IncFII(K)', '95.95', '100'],
          ['ColRNAI', 'ColRNAI', '100', '100'],
        ],
      ),
    ],
  },
  Virulence: {
    pairs: [
      ['Virulence score', '1 - yersiniabactin only'],
      ['Hypermucoidy (RmpADC / rmpA2)', 'rmp 1; KpVP-1 / -'],
    ],
    tables: [
      table(
        ['Factor', 'Lineage', 'ST'],
        [
          ['Yersiniabactin', 'ybt 9; ICEKp3', '202'],
          ['Colibactin', '-', '-'],
          ['Aerobactin', '-', '-'],
          ['Salmochelin', 'iro 1', '1'],
        ],
      ),
    ],
  },
  'Core Stats': {
    pairs: [
      ['Core matches', '2'],
      ['Core families', '0.1%'],
      ['Complete alleles', '0'],
      ['Families matched', '2'],
      ['Pathogenwatch reference', 'WHO_K'],
    ],
  },
  'Assembly QC & Stats': {
    pairs: [
      ['QC', 'Failed'],
      ['Genome length', '8,205,608'],
      ['No. contigs', '142'],
      ['Largest contig', '422,710'],
      ['Average contig length', '57,786'],
      ['N50', '156,483'],
      ["N's per 100 kbp", '18.1'],
      ['GC content', '48.93%'],
    ],
  },
  Organism: {
    pairs: [
      ['Taxonomy ID', '573'],
      ['Species name', 'Klebsiella pneumoniae'],
      ['Reference', 'GCF_001644765.1'],
      ['Mash distance', '0.0167251'],
      ['p-value', '0'],
      ['Matching hashes', '543/1000'],
    ],
  },
};

const KPNEUMO_DETAILS = {
  name: 'SAMN23798746',
  species: 'Klebsiella pneumoniae',
  organismId: '573',
  mlst: '392',
  cgmlstSt: '8c6dfcc964f22f2f71dcc5b3314c64e1f05cf31c',
  kaptiveK: 'KL27',
  kaptiveO: 'OL4',
  corefp: 'WHO_K',
  length: 8205608,
  n50: 156483,
  contigs: 142,
  gcContent: 48.93,
  qc: false,
  runAccession: 'SRR17175732',
  sampleAccession: 'SAMN23798746',
  studyAccession: 'PRJNA787392',
};

/** SAMEA111343305, an N. gonorrhoeae: two Sequence types, two schemes. */
const NGONO = {
  Typing: {
    subsections: [
      {
        title: 'MLST - Multilocus sequence typing',
        pairs: [['Sequence type', '7827']],
        tables: [
          table(['abcZ', 'adk', 'aroE', 'fumC', 'gdh', 'pdhC', 'pgm'], [['59', '39', '67', '158', '148', '153', '65']]),
        ],
      },
      {
        title: 'NG-STAR – Sequence typing for antimicrobial resistance',
        pairs: [['Sequence type', '38']],
        tables: [
          table(['penA', 'mtrR', 'porB', 'ponA', 'gyrA', 'parC', '23S'], [['13.001', '19', '8', '1', '1', '9', '100']]),
        ],
      },
      {
        title: 'NG-MAST – Multi-antigen sequence typing',
        pairs: [
          ['NG-Mast', '-'],
          ['POR', 'new'],
          ['TBPB', '4'],
        ],
      },
    ],
  },
  AMR: {
    subsections: [
      {
        title: 'PAARSNP AMR',
        note: 'PAARSNP AMR - Library 485 version 0.0.17',
        tables: [
          table(
            ['Agent', 'Inferred resistance', 'Known determinants'],
            [
              ['Azithromycin', 'None', 'mtrR_G45D; mtrR_promoter_a-57del'],
              ['Ciprofloxacin', 'Resistant', 'gyrA_S91F/D95G; parC_D86N'],
              ['Spectinomycin', 'None', '-'],
            ],
          ),
        ],
      },
    ],
  },
  'Assembly QC & Stats': { pairs: [['QC', 'Passed']] },
  Organism: { pairs: [['Species name', 'Neisseria gonorrhoeae']] },
};

/** SAMEA112364795, an S. Typhi: two AMR tables with identical headers. */
const STYPHI = {
  Typing: {
    subsections: [
      { title: 'MLST - Multilocus sequence typing', pairs: [['Sequence type', '1']] },
      {
        title: 'Serotype - SISTR',
        pairs: [
          ['Subspecies', 'enterica'],
          ['Serotype', 'Typhi'],
        ],
      },
      { title: 'Serotype - SeqSero2', pairs: [['Serotype', 'Paratyphi B']] },
      { title: 'Genotyphi', note: 'https://github.com/katholt/genotyphi', pairs: [['Genotype', '4.3.1.1.EA1']] },
    ],
  },
  AMR: {
    subsections: [
      {
        title: 'PAARSNP AMR',
        note: 'PAARSNP AMR - Library 90370 version 0.0.17',
        tables: [
          table(
            ['Agent', 'Inferred resistance', 'Known determinants'],
            [
              ['Ampicillin', 'Resistant', 'blaTEM-1D'],
              ['Ciprofloxacin', 'Intermediate', 'gyrA_D87G'],
            ],
          ),
        ],
      },
      {
        title: 'ResfinderPlus AMR',
        note: 'https://genepi.food.dtu.dk/resfinder',
        tables: [
          table(
            ['Agent', 'Inferred resistance', 'Known determinants'],
            [
              ['Cefoxitin', 'None', '-'],
              ['Gentamicin', 'Resistant', 'aac(3)-IId'],
            ],
          ),
        ],
      },
    ],
  },
  'Assembly QC & Stats': { pairs: [['QC', 'Passed']] },
  Organism: { pairs: [['Species name', 'Salmonella enterica']] },
};

/** SAMN20398278, an S. pneumoniae: PBP types and a predicted-MIC table. */
const STREPNEUMO = {
  Typing: {
    subsections: [
      { title: 'MLST - Multilocus sequence typing', pairs: [['Sequence type', '62']] },
      {
        title: 'PBP types',
        pairs: [
          ['PBP1a', '2'],
          ['PBP2b', '6'],
          ['PBP2x', '0'],
        ],
      },
      { title: 'Serotype - SeroBA', note: 'SeroBA', pairs: [['Serotype', '11A']] },
      { title: 'Strain', pairs: [['GSPC', '3']] },
    ],
  },
  AMR: {
    subsections: [
      {
        title: 'PAARSNP AMR',
        note: 'PAARSNP AMR - Library 1313 version 0.0.21',
        tables: [table(['Agent', 'Inferred resistance', 'Known determinants'], [['Erythromycin', 'None', '-']])],
      },
      {
        title: 'PBP Analysis',
        note: 'PBP Analysis - Li et al, 2016',
        tables: [
          table(
            ['Agent', 'Predicted MIC', 'Inferred phenotype (non/meningitis)'],
            [
              ['Amoxicillin', '<= 0.03', 'Sensitive'],
              ['Penicillin', '<= 0.03', 'Sensitive / Sensitive'],
            ],
          ),
        ],
      },
    ],
  },
  'Assembly QC & Stats': { pairs: [['QC', 'Passed']] },
  Organism: { pairs: [['Species name', 'Streptococcus pneumoniae']] },
};

describe('parseMlst', () => {
  it('reads the sequence type and its alleles', () => {
    const row = parseMlst(KPNEUMO, KPNEUMO_DETAILS, GENOME);
    assert.equal(row.ST, '392');
    assert.equal(row.gapA, '3');
    assert.equal(row.tonB, '40');
    assert.equal(row['Genome ID'], GENOME.uuid);
  });

  it('takes the MLST scheme, not another that also has a Sequence type', () => {
    // N. gonorrhoeae has NG-STAR under Typing too, whose ST is 38.
    assert.equal(parseMlst(NGONO, { mlst: '7827' }, GENOME).ST, '7827');
    assert.equal(parseMlst(NGONO, {}, GENOME).ST, '7827');
  });
});

describe('parseMetrics', () => {
  it('finds the section under the name the live reports use', () => {
    // pf-webspyder asks for 'QC & Stats' and the reports say
    // 'Assembly QC & Stats', so its metrics have all been coming back empty.
    const row = parseMetrics(KPNEUMO, KPNEUMO_DETAILS, GENOME);
    assert.equal(row.QC, 'Failed');
    assert.equal(row['Genome Length'], '8205608');
    assert.equal(row['Largest contig'], '422710');
    assert.equal(row['GC Content'], '48.93');
    assert.equal(row['Average Contig Length'], '57786');
  });

  it('falls back to the details payload where the report says nothing', () => {
    const row = parseMetrics({}, { qc: true, length: 2056312, contigs: 100, n50: 46865 }, GENOME);
    assert.equal(row.QC, 'Passed');
    assert.equal(row['Genome Length'], 2056312);
    assert.equal(row['No. Contigs'], 100);
  });
});

describe('parseSpeciator', () => {
  it('reads the species call and splits the genus off it', () => {
    const row = parseSpeciator(KPNEUMO, KPNEUMO_DETAILS, GENOME);
    assert.equal(row['Species Name'], 'Klebsiella pneumoniae');
    assert.equal(row['Genus Name'], 'Klebsiella');
    assert.equal(row['Species ID'], '573');
    assert.equal(row['Matching Hashes'], '543/1000');
  });
});

describe('parseKaptive', () => {
  it('tells the two Confidence keys apart by the order they appear in', () => {
    // The subsection lists the K locus and its confidence, then the O locus
    // and its confidence, and calls both of them Confidence.
    const row = parseKaptive(KPNEUMO, KPNEUMO_DETAILS, GENOME);
    assert.equal(row['K locus'], 'KL27');
    assert.equal(row['K Confidence'], 'Typeable');
    assert.equal(row['O locus'], 'OL4');
    assert.equal(row['Predicted O type'], 'O4');
    assert.equal(row['O Confidence'], 'Untypeable');
  });

  it('reads the older OC wording as well as the current O wording', () => {
    const older = {
      Typing: {
        subsections: [
          {
            title: 'Capsule (K) and OC serotype predictions',
            pairs: [
              ['K locus', 'KL102'],
              ['Confidence', 'Good'],
              ['OC locus', 'OCL1'],
              ['Confidence', 'Low'],
            ],
          },
        ],
      },
    };
    const row = parseKaptive(older, {}, GENOME);
    assert.equal(row['K Confidence'], 'Good');
    assert.equal(row['O locus'], 'OCL1');
    assert.equal(row['O Confidence'], 'Low');
  });

  it('falls back to the details payload for a locus the report omits', () => {
    assert.equal(parseKaptive({}, KPNEUMO_DETAILS, GENOME)['K locus'], 'KL27');
  });
});

describe('parseCgmlst', () => {
  it('reads the lineage and rewrites the LIN code with commas', () => {
    const row = parseCgmlst(KPNEUMO, KPNEUMO_DETAILS, GENOME);
    assert.equal(row['LIN code'], '0,0,197,0,25,0,53,0,0,0');
    assert.equal(row.Sublineage, '147');
    assert.equal(row['Clonal Group'], '147');
    assert.equal(row['Core Genome ST'], '71209');
  });

  it('splits an identity string into its three figures', () => {
    const report = {
      Typing: { subsections: [{ title: 'Core (cgMLST) lineage', pairs: [['Identity', '98.5554% (614/623)']] }] },
    };
    const row = parseCgmlst(report, {}, GENOME);
    assert.equal(row['Identity %'], '98.5554');
    assert.equal(row['Identical Loci'], '614');
    assert.equal(row['Compared Loci'], '623');
  });
});

describe('parseKleborate', () => {
  const row = parseKleborate(KPNEUMO, KPNEUMO_DETAILS, GENOME);

  it('gives every column the Kleborate CSV has', () => {
    assert.equal(Object.keys(row).length, 117);
  });

  it('keeps point mutations out of the acquired-gene columns', () => {
    // pf-webspyder copies the cell whole, so its Flq_acquired reads
    // "norA, qnrB1, aac(6')-Ib-cr, GyrA:p.Ser83Ile, ParC:p.Ser80Ile" — a
    // gene column holding two mutations.
    assert.equal(row.Flq_acquired, "norA;qnrB1;aac(6')-Ib-cr");
    assert.equal(row.Flq_mutations, 'GyrA:p.Ser83Ile;ParC:p.Ser80Ile');
    assert.equal(row.Col_mutations, 'mgrb:c.A73del');
    assert.equal(row.Col_acquired, '-');
  });

  it('separates the chromosomal beta-lactamase from the acquired ones', () => {
    // SHV is K. pneumoniae's own; OXA-1 and PC1-6 were acquired; CTX-M-15 is
    // repeated from the Cephalosporins row and stays where that row put it.
    assert.equal(row.Bla_chr, 'SHV-11');
    assert.equal(row.Bla_acquired, 'OXA-1;PC1-6 (homolog)');
    assert.equal(row.Bla_ESBL_acquired, 'CTX-M-15');
  });

  it('fills the inhibitor-combination columns the published data holds', () => {
    // Absent from pf-webspyder's class map, so it drops them silently.
    const combined = {
      ...KPNEUMO,
      AMR: {
        subsections: [
          {
            title: 'Kleborate AMR',
            tables: [
              table(
                ['Drug/Class', 'Resistance Determinants'],
                [
                  ['Cephalosporins (3rd gen.) + β-lactamase inhibitors', 'CTX-M-15'],
                  ['Penicillins + β-lactamase inhibitors', 'OXA-1'],
                ],
              ),
            ],
          },
        ],
      },
    };
    const inhibitors = parseKleborate(combined, KPNEUMO_DETAILS, GENOME);
    assert.equal(inhibitors.Bla_ESBL_inhR_acquired, 'CTX-M-15');
    assert.equal(inhibitors.Bla_inhR_acquired, 'OXA-1');
  });

  it('reads the virulence lineages and their sequence types', () => {
    assert.equal(row.Yersiniabactin, 'ybt 9; ICEKp3');
    assert.equal(row.YbST, '202');
    assert.equal(row.Salmochelin, 'iro 1');
    assert.equal(row.SmST, '1');
    assert.equal(row.Colibactin, '-');
    assert.equal(row.CbST, '0');
    assert.equal(row.RmpADC, 'rmp 1; KpVP-1');
    assert.equal(row.rmpA2, '-');
  });

  it('takes the virulence score the report states', () => {
    assert.equal(row.virulence_score, '1');
  });

  it('derives the virulence score where the report does not state it', () => {
    const unstated = { ...KPNEUMO, Virulence: { tables: KPNEUMO.Virulence.tables } };
    assert.equal(parseKleborate(unstated, KPNEUMO_DETAILS, GENOME).virulence_score, '1');

    const converged = {
      ...KPNEUMO,
      Virulence: {
        tables: [
          table(
            ['Factor', 'Lineage', 'ST'],
            [
              ['Yersiniabactin', 'ybt 9; ICEKp3', '202'],
              ['Colibactin', 'clb 2; ICEKp10', '12'],
              ['Aerobactin', 'iuc 1', '1'],
            ],
          ),
        ],
      },
    };
    assert.equal(parseKleborate(converged, KPNEUMO_DETAILS, GENOME).virulence_score, '5');
  });

  it('scores resistance the way Kleborate defines it', () => {
    // An ESBL and no carbapenemase is 1. Checked against all 48,158
    // published K. pneumoniae genomes, which agree without exception.
    assert.equal(row.resistance_score, '1');

    const carbapenemase = {
      ...KPNEUMO,
      AMR: {
        subsections: [
          {
            title: 'Kleborate AMR',
            tables: [
              table(
                ['Drug/Class', 'Resistance Determinants'],
                [
                  ['Carbapenems', 'KPC-3'],
                  ['Colistin', 'None found'],
                ],
              ),
            ],
          },
        ],
      },
    };
    assert.equal(parseKleborate(carbapenemase, KPNEUMO_DETAILS, GENOME).resistance_score, '2');

    const andColistin = {
      ...KPNEUMO,
      AMR: {
        subsections: [
          {
            title: 'Kleborate AMR',
            tables: [
              table(
                ['Drug/Class', 'Resistance Determinants'],
                [
                  ['Carbapenems', 'KPC-3'],
                  ['Colistin', 'mgrb:c.A73del'],
                ],
              ),
            ],
          },
        ],
      },
    };
    assert.equal(parseKleborate(andColistin, KPNEUMO_DETAILS, GENOME).resistance_score, '3');
  });

  it('counts the classes and genes without the chromosomal beta-lactamase', () => {
    // Aminoglycosides, 3rd-gen cephalosporins, colistin (by mutation),
    // fluoroquinolones, penicillins, sulfonamides, tetracycline and
    // trimethoprim: eight classes. The genes are counted per class, as
    // Kleborate counts them, so aac(6')-Ib-cr counts in both of its.
    assert.equal(row.resistance_class_count, '8');
    assert.equal(row.resistance_gene_count, '16');
  });

  it('counts the ambiguous bases from the rate and the genome length', () => {
    assert.equal(row.ambiguous_bases, 'yes (1485)');
    assert.equal(row.QC_warnings, 'ambiguous_bases');
  });

  it('carries the Kaptive and cgMLST calls into their Kleborate columns', () => {
    assert.equal(row.K_locus, 'KL27');
    assert.equal(row.K_type, 'K27');
    assert.equal(row.O_locus, 'OL4');
    assert.equal(row.O_locus_confidence, 'Untypeable');
    assert.equal(row.clonal_complex, 'CG147');
  });

  it('leaves the columns a report cannot fill at their defaults', () => {
    assert.equal(row.ybtS, '-');
    assert.equal(row['Kleborate version'], '');
    assert.equal(row.wzi, '');
  });
});

describe('resistanceFlag', () => {
  it('is 1 only for a resistant call', () => {
    assert.equal(resistanceFlag('Resistant'), 1);
    assert.equal(resistanceFlag('None'), 0);
  });

  it('counts Intermediate as not resistant', () => {
    // Settled against the data, not assumed: across 696 S. pneumoniae genomes
    // in both the published database and a fresh download, the previous
    // pipeline wrote 0 for Intermediate in 45 of 48 cases.
    assert.equal(resistanceFlag('Intermediate'), 0);
  });

  it('counts S. aureus inducible clindamycin resistance as resistant', () => {
    // A curation decision, taken in December 2026 and following CLSI and IDSA:
    // clindamycin therapy selects for the constitutive phenotype. It departs
    // from the published data, which wrote 0 for all 1,500 matched genomes, so
    // it is pinned here to make any later change a visible one.
    assert.equal(resistanceFlag('Inducible'), 1);
    assert.equal(resistanceFlag(' inducible '), 1);
  });

  it('is 0 for a missing or empty call rather than undefined', () => {
    // Every published collection has a number in these columns, so an absent
    // phenotype has to land on one too.
    assert.equal(resistanceFlag(undefined), 0);
    assert.equal(resistanceFlag(null), 0);
    assert.equal(resistanceFlag(''), 0);
  });

  it('ignores case and surrounding space', () => {
    assert.equal(resistanceFlag(' resistant '), 1);
    assert.equal(resistanceFlag('RESISTANT'), 1);
  });
});

describe('parsePaarsnp', () => {
  it('writes the phenotype as the 0/1 flag every collection stores', () => {
    // Pathogenwatch says 'Resistant' and 'None'; the dashboard rules compare
    // against '1', so the phenotype cannot be written through as prose.
    const row = parsePaarsnp(NGONO, {}, GENOME);
    assert.equal(row.Ciprofloxacin, 1);
    assert.equal(row.Spectinomycin, 0);
  });

  it('keeps the library version the subsection links', () => {
    // pf-webspyder has the column and no way to fill it.
    assert.equal(parsePaarsnp(NGONO, {}, GENOME)['Library Version'], '0.0.17');
  });

  it('takes PAARSNP, not the other AMR table with the same headers', () => {
    // S. Typhi reports PAARSNP and ResfinderPlus side by side. Gentamicin is
    // only in the ResfinderPlus table, and Ampicillin only in PAARSNP's.
    const row = parsePaarsnp(STYPHI, {}, GENOME);
    assert.equal(row.Ampicillin, 1);
    assert.ok(!('Gentamicin' in row));
  });
});

describe('parsePaarsnpSnpsGenes', () => {
  it('separates the variants from the acquired genes', () => {
    const row = parsePaarsnpSnpsGenes(STYPHI, {}, GENOME);
    assert.equal(row.Variants, 'gyrA_D87G');
    assert.equal(row.Acquired, 'blaTEM-1D');
  });

  it('reports nothing acquired where every determinant is a variant', () => {
    const row = parsePaarsnpSnpsGenes(NGONO, {}, GENOME);
    assert.equal(row.Variants, 'mtrR_G45D,mtrR_promoter_a-57del,gyrA_S91F/D95G,parC_D86N');
    assert.equal(row.Acquired, '');
  });
});

describe('isVariant, through parsePaarsnpSnpsGenes', () => {
  // The determinants are what PAARSNP names them; only the split is tested.
  const relatorio = nomes => ({
    AMR: {
      subsections: [
        {
          title: 'PAARSNP AMR',
          tables: [
            {
              headers: ['Agent', 'Inferred resistance', 'Known determinants'],
              rows: [['Erythromycin', 'Resistant', nomes.join(',')]],
            },
          ],
        },
      ],
    },
  });
  const dividir = nomes => {
    const row = parsePaarsnpSnpsGenes(relatorio(nomes), {}, GENOME);
    return { acquired: row.Acquired.split(',').filter(Boolean), variants: row.Variants.split(',').filter(Boolean) };
  };

  it('keeps an acquired gene whose own name carries underscores out of Variants', () => {
    // The whole reason this rule changed. S. pneumoniae writes its genes this
    // way, and asking whether the name had an underscore put every one of them
    // in Variants — so the AMR marker plots had no kanamycin marker, though
    // aph_3'_III_1 is in 477 of the 509 kanamycin-resistant genomes.
    const { acquired, variants } = dividir(["aph_3'_III_1", 'tetM_12', 'mefA_10', 'cat_pC194', 'ermB']);
    assert.deepEqual(acquired.sort(), ["aph_3'_III_1", 'cat_pC194', 'ermB', 'mefA_10', 'tetM_12'].sort());
    assert.deepEqual(variants, []);
  });

  it('still reads a substitution as a mutation', () => {
    const { acquired, variants } = dividir(['gyrA_S81F', 'folA_I100L', 'parE_D435N', '23S_rRNA_a2062g']);
    assert.deepEqual(variants.sort(), ['23S_rRNA_a2062g', 'folA_I100L', 'gyrA_S81F', 'parE_D435N'].sort());
    assert.deepEqual(acquired, []);
  });

  it('reads an insertion, deletion or promoter change as a mutation', () => {
    const { variants } = dividir(['folP_aa_insert_57-70', 'mtrR_promoter_a-57del', 'penA_ins346D/A501V/P551S']);
    assert.equal(variants.length, 3);
  });

  it('does not mistake a plasmid or allele number for a substitution', () => {
    // cat_pC194 ends in digits with a letter before them, and tetM_2 is a
    // bare allele number; neither says anything changed.
    const { acquired, variants } = dividir(['cat_pC194', 'tetM_2', "aac_6'_Ie_aph_2''_Ia", 'blaTEM-1D']);
    assert.equal(variants.length, 0);
    assert.equal(acquired.length, 4);
  });
});

describe('parseGenotyphi', () => {
  it('reads the genotype, which is what the S. Typhi dashboard groups by', () => {
    assert.equal(parseGenotyphi(STYPHI, {}, GENOME).Genotype, '4.3.1.1.EA1');
  });

  it('falls back to the details payload where the report omits the section', () => {
    assert.equal(parseGenotyphi({}, { genotype: '2.3.3' }, GENOME).Genotype, '2.3.3');
  });

  it('is empty rather than a guess when neither has it', () => {
    assert.equal(parseGenotyphi({}, {}, GENOME).Genotype, '');
  });
});

describe('parseNgstar', () => {
  it('reads the NG-STAR sequence type, which pf-webspyder leaves empty', () => {
    const row = parseNgstar(NGONO, {}, GENOME);
    assert.equal(row.ST, '38');
    assert.equal(row.penA, '13.001');
    assert.equal(row['23S'], '100');
  });
});

describe('parseSerotype and parsePoppunk', () => {
  it('reads the SeroBA call and the GPSC strain', () => {
    assert.equal(parseSerotype(STREPNEUMO, {}, GENOME).Serotype, '11A');
    assert.equal(parsePoppunk(STREPNEUMO, { poppunk: 3 }, GENOME).Lineage, 3);
    assert.equal(parsePoppunk(STREPNEUMO, {}, GENOME).Lineage, '3');
  });
});

describe('parseSpnPbpAmr', () => {
  it('reads the predicted MICs and the PBP alleles', () => {
    const row = parseSpnPbpAmr(STREPNEUMO, {}, GENOME);
    assert.equal(row.Amoxicillin, '<= 0.03');
    assert.equal(row.Penicillin, '<= 0.03');
    assert.equal(row.PBP1a, '2');
    assert.equal(row.PBP2x, '0');
    // Erythromycin is PAARSNP's, not the PBP table's.
    assert.ok(!('Erythromycin' in row));
  });
});

describe('parsePlasmidfinder', () => {
  it('gives one row per replicon, renamed as the CSV names them', () => {
    const rows = parsePlasmidfinder(KPNEUMO, {}, GENOME);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], {
      'Genome ID': GENOME.uuid,
      'Genome Name': GENOME.name,
      Contig: 'IncFII(K)',
      'Inc Match': 'IncFII(K)',
      'Percent Identity': '95.95',
      'Match Coverage': '100',
    });
  });

  it('gives one bare row where no replicon was found', () => {
    assert.deepEqual(parsePlasmidfinder({}, {}, GENOME), [{ 'Genome ID': GENOME.uuid, 'Genome Name': GENOME.name }]);
  });
});

describe('parseAnalyses', () => {
  it('runs every analysis the organism has', () => {
    const parsed = parseAnalyses('kpneumo', KPNEUMO, KPNEUMO_DETAILS, GENOME);
    assert.deepEqual(Object.keys(parsed).sort(), [...ANALYSES.kpneumo].sort());
    assert.equal(parsed.Kleborate.ST, '392');
  });

  it('refuses an organism with no analyses configured, rather than guessing', () => {
    assert.throws(() => parseAnalyses('ecoli', KPNEUMO, {}, GENOME), /no analyses configured/);
  });
});

describe('missingSections', () => {
  it('is empty for a whole report', () => {
    assert.deepEqual(missingSections('kpneumo', KPNEUMO), []);
    assert.deepEqual(missingSections('ngono', NGONO), []);
  });

  it('names what a half-drawn report is missing', () => {
    // A genome whose report came back short should not be published as one
    // with nothing found.
    assert.deepEqual(missingSections('kpneumo', { Typing: KPNEUMO.Typing }), [
      'AMR',
      'Virulence',
      'QC & Stats',
      'Organism',
    ]);
  });

  it('says nothing about an organism that is not downloaded from here', () => {
    assert.deepEqual(missingSections('ecoli', {}), []);
  });
});

describe('genomeRow', () => {
  const row = genomeRow('kpneumo', {
    uuid: GENOME.uuid,
    details: KPNEUMO_DETAILS,
    report: KPNEUMO,
    project: 'Always-on',
    projectId: 1,
  });

  it('flattens a downloaded genome into the columns harmonisation reads', () => {
    assert.equal(row['Genome ID'], GENOME.uuid);
    assert.equal(row['Genome Name'], 'SAMN23798746');
    assert.equal(row.Country, 'US');
    assert.equal(row.Date, '2017-10');
    assert.equal(row.ST, '392');
    assert.equal(row['Run accession'], 'SRR17175732');
    assert.equal(row.Project, 'Always-on');
  });

  it('carries every analysis column through', () => {
    assert.equal(row.Bla_chr, 'SHV-11');
    assert.equal(row['LIN code'], '0,0,197,0,25,0,53,0,0,0');
    assert.equal(row['Species Name'], 'Klebsiella pneumoniae');
    assert.equal(row['K Confidence'], 'Typeable');
  });

  it('qualifies a Version column by the analysis that reported it', () => {
    // Four analyses have a column called Version, meaning four different
    // things, so flattening them unqualified would leave one.
    const strep = genomeRow('strepneumo', { uuid: GENOME.uuid, details: {}, report: STREPNEUMO });
    assert.equal(strep['PAARSNP Library Version'], '0.0.21');
    assert.equal(strep['MLST Version'], '');
    assert.ok(!('Version' in strep));
  });

  it('keeps the plasmid findings as a list, since there can be several', () => {
    assert.equal(row.PlasmidFinder.length, 2);
  });
});
