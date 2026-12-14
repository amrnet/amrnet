// Drug rules for Salmonella, where the column has to have one of the values to validate the rule. For frequencies and
// drug resistance graphs
export const drugRulesST = [
  { key: 'Ampicillin/Amoxicillin', columnID: 'blaTEM-1D', values: ['1'] },
  { key: 'Azithromycin', columnID: 'azith_pred_pheno', values: ['AzithR'] },
  { key: 'Ceftriaxone', columnID: 'ESBL_category', values: ['ESBL'] },
  { key: 'Chloramphenicol', columnID: 'chloramphenicol_category', values: ['ChlR'] },
  {
    // Ciprofloxacin non-susceptible (CipNS) = intermediate + resistant, per the
    // WHO/CLSI convention that "non-susceptible" includes the resistant subset.
    // This is the headline ciprofloxacin metric (TyphiNET terminology). The
    // separate 'Ciprofloxacin' rule was removed as redundant with this.
    key: 'Ciprofloxacin NS',
    columnID: 'cip_pred_pheno',
    values: ['CipNS', 'CipR'],
    legends: 'Ciprofloxacin (non-susceptible)',
  },
  { key: 'Ciprofloxacin R', columnID: 'cip_pred_pheno', values: ['CipR'], legends: 'Ciprofloxacin (resistant)' },
  { key: 'Sulfonamides', columnID: 'sul_any', values: ['1'] },
  { key: 'Tetracycline', columnID: 'tetracycline_category', values: ['TetR'] },
  { key: 'Trimethoprim', columnID: 'dfra_any', values: ['1'] },
  { key: 'Trimethoprim-sulfamethoxazole', columnID: 'co_trim', values: ['1'] },
  { key: 'MDR', columnID: 'MDR', values: ['MDR'], legends: 'Multidrug resistant (MDR)' },
  { key: 'XDR', columnID: 'XDR', values: ['XDR'], legends: 'Extensively drug resistant (XDR)' },
  { key: 'Pansusceptible', columnID: 'amr_category', values: ['No AMR detected'] },
];

export const statKeysST = [
  { name: 'Ampicillin/Amoxicillin', column: 'blaTEM-1D', key: '1', resistanceView: true },
  { name: 'Azithromycin', column: 'azith_pred_pheno', key: 'AzithR', resistanceView: true },
  { name: 'Ceftriaxone', column: 'ESBL_category', key: 'ESBL', resistanceView: true },
  { name: 'Chloramphenicol', column: 'chloramphenicol_category', key: 'ChlR', resistanceView: true },
  // CipNS here must equal NS + R (see drugRulesST). The statKeys format matches a
  // single key, which can't express "CipNS OR CipR" on cip_pred_pheno, so read
  // the precomputed boolean `CipNS` column (1 = non-susceptible, i.e. NS or R).
  { name: 'CipNS', column: 'CipNS', key: 1, resistanceView: true },
  { name: 'CipR', column: 'cip_pred_pheno', key: 'CipR', resistanceView: true },
  { name: 'H58', column: 'GENOTYPE_SIMPLE', key: 'H58' },
  { name: 'Sulfonamides', column: 'sul_any', key: '1', resistanceView: true },
  { name: 'Tetracycline', column: 'tetracycline_category', key: 'TetR', resistanceView: true },
  { name: 'Trimethoprim', column: 'dfra_any', key: '1', resistanceView: true },
  { name: 'Trimethoprim-sulfamethoxazole', column: 'co_trim', key: '1', resistanceView: true },
  { name: 'MDR', column: 'MDR', key: 'MDR', resistanceView: true },
  { name: 'XDR', column: 'XDR', key: 'XDR', resistanceView: true },
  { name: 'Pansusceptible', column: 'amr_category', key: 'No AMR detected', resistanceView: true },
];

// Drug rules for Klebsiella, where the column has to be any value other than '-' to validate the rule. For frequencies
// and drug resistance graphs
export const drugRulesKP = [
  { key: 'Aminoglycosides', columnIDs: ['AGly_acquired'] },
  { key: 'Carbapenems', columnIDs: ['Bla_Carb_acquired'] },
  { key: 'Chloramphenicol', columnIDs: ['Phe_acquired'] },
  { key: 'Ciprofloxacin R', columnIDs: ['Flq_acquired', 'Flq_mutations'] },
  { key: 'Colistin', columnIDs: ['Col_acquired', 'Col_mutations'] },
  { key: 'ESBL', columnIDs: ['Bla_ESBL_acquired', 'Bla_Carb_acquired', 'Bla_ESBL_inhR_acquired'] },
  { key: 'Fosfomycin', columnIDs: ['Fcyn_acquired'] },
  { key: 'Sulfonamides', columnIDs: ['Sul_acquired'] },
  { key: 'Tetracycline', columnIDs: ['Tet_acquired'] },
  { key: 'Tigecycline', columnIDs: ['Tgc_acquired'] },
  { key: 'Trimethoprim', columnIDs: ['Tmt_acquired'] },
  { key: 'Trimethoprim-sulfamethoxazole', columnIDs: ['Tmt_acquired', 'Sul_acquired'], every: true },
];

export const drugRulesKPOnlyMarkers = [
  { key: 'SHV mutations', columnIDs: ['SHV_mutations'] },
  { key: 'Porin mutations', columnIDs: ['Omp_mutations'] },
];

export const statKeysKP = [
  { name: 'Aminoglycosides', column: 'AGly_acquired', key: '-', resistanceView: true },
  { name: 'Carbapenems', column: 'Bla_Carb_acquired', key: '-', resistanceView: true },
  { name: 'Chloramphenicol', column: 'Phe_acquired', key: '-', resistanceView: true },
  { name: 'Ciprofloxacin R', column: ['Flq_acquired', 'Flq_mutations'], key: '-', resistanceView: true },
  { name: 'Colistin', column: ['Col_acquired', 'Col_mutations'], key: '-', resistanceView: true },
  {
    name: 'ESBL',
    column: ['Bla_ESBL_acquired', 'Bla_Carb_acquired', 'Bla_ESBL_inhR_acquired'],
    key: '-',
    resistanceView: true,
  },
  { name: 'Fosfomycin', column: 'Fcyn_acquired', key: '-', resistanceView: true },
  { name: 'Sulfonamides', column: 'Sul_acquired', key: '-', resistanceView: true },
  { name: 'Tetracycline', column: 'Tet_acquired', key: '-', resistanceView: true },
  { name: 'Tigecycline', column: 'Tgc_acquired', key: '-', resistanceView: true },
  { name: 'Trimethoprim', column: 'Tmt_acquired', key: '-', resistanceView: true },
  // Co-trimoxazole needs BOTH determinants (mirrors markerRulesKP's `every: true`
  // for this drug): a genome with only a trimethoprim OR only a sulfonamide
  // marker is not co-trimoxazole resistant. Without `every` here, getMapStatsData
  // treated either column as sufficient (OR), making the map's
  // 'Trimethoprim-sulfamethoxazole' a superset of 'Trimethoprim' instead of a
  // subset — so selecting both together on the map did not collapse to the
  // smaller set (the same class of bug as the CipR ⊄ CipNS combination).
  {
    name: 'Trimethoprim-sulfamethoxazole',
    column: ['Tmt_acquired', 'Sul_acquired'],
    key: '-',
    resistanceView: true,
    every: true,
  },
  // Magiorakos over the ten categories drugRulesKP can score: MDR at three or
  // more, XDR at all but two of them. Computed, with no column to read.
  { name: 'MDR', column: null, key: 'MDR', resistanceView: true, computed: true, classCount: true },
  { name: 'XDR', column: null, key: 'XDR', resistanceView: true, computed: true, classCount: true },
  { name: 'Pansusceptible', column: 'num_resistance_classes', key: '0', resistanceView: true },
];

export const statKeysKPOnlyMarkers = [
  { name: 'SHV mutations', column: 'SHV_mutations', key: '-' },
  { name: 'Porin mutations', column: 'Omp_mutations', key: '-' },
];

export const drugRulesNG = [
  { key: 'Azithromycin', columnID: ['Azithromycin'], values: ['1'] },
  { key: 'Benzylpenicillin', columnID: ['Penicillin'], values: ['1'] },
  { key: 'Cefixime', columnID: ['Cefixime'], values: ['1'] },
  { key: 'Ceftriaxone', columnID: ['CefR1'], values: ['1'] },
  { key: 'Ciprofloxacin', columnID: ['Ciprofloxacin'], values: ['1'] },
  { key: 'Spectinomycin', columnID: ['Spectinomycin'], values: ['1'] },
  { key: 'Sulfonamides', columnID: ['Sulfonamides'], values: ['1'] },
  { key: 'Tetracycline', columnID: ['Tetracycline'], values: ['1'] },
  { key: 'MDR', columnID: 'MDR', values: ['1'], legends: 'Multidrug resistant (MDR)' },
  { key: 'XDR', columnID: 'XDR', values: ['1'], legends: 'Extensively drug resistant (XDR)' },
  {
    key: 'Susceptible to cat I/II drugs',
    columnID: ['Susceptible'],
    values: ['1'],
    legends: 'Susceptible to cat I/II drugs',
  },
];

export const drugRulesMDRXDR_NG = {
  MDR: [
    {
      columns: ['Azithromycin', 'Ceftriaxone', 'Cefixime'],
      value: 1,
      matches: 1,
    },
    {
      columns: ['Ciprofloxacin', 'Spectinomycin', 'Penicillin'],
      value: 1,
      matches: 2,
    },
  ],
  // XDR takes TWO or more category I drugs, where MDR takes one. This read
  // `matches: 1` until the December 2026 review, which made XDR a strict
  // superset of MDR on the category I side and so overcounted it. Both the
  // user guide and the AMR prevalence tooltip already said "two of
  // Azithromycin / Ceftriaxone / Cefixime", as does the surveillance
  // definition; the rule is what disagreed.
  XDR: [
    {
      columns: ['Azithromycin', 'Ceftriaxone', 'Cefixime'],
      value: 1,
      matches: 2,
    },
    {
      columns: ['Ciprofloxacin', 'Spectinomycin', 'Penicillin'],
      value: 1,
      matches: 3,
    },
  ],
};

export const statKeysNG = [
  { name: 'Azithromycin', column: 'Azithromycin', key: '1', resistanceView: true },
  { name: 'Benzylpenicillin', column: 'Penicillin', key: '1', resistanceView: true },
  { name: 'Cefixime', column: 'Cefixime', key: '1', resistanceView: true },
  { name: 'Ceftriaxone', column: 'CefR1', key: '1', resistanceView: true },
  { name: 'Ciprofloxacin', column: 'Ciprofloxacin', key: '1', resistanceView: true },
  { name: 'Spectinomycin', column: 'Spectinomycin', key: '1', resistanceView: true },
  { name: 'Sulfonamides', column: 'Sulfonamides', key: '1', resistanceView: true },
  { name: 'Tetracycline', column: 'Tetracycline', key: '1', resistanceView: true },
  { name: 'MDR', column: 'MDR', key: '1', resistanceView: true },
  { name: 'XDR', column: 'XDR', key: '1', resistanceView: true },
  { name: 'Susceptible', column: 'Susceptible', key: '1', resistanceView: true },
];

// Salmonella Typhi drug classes rules for determinants graph
export const drugClassesRulesSTHeatMap = {
  'Ampicillin/Amoxicillin': [
    {
      name: 'blaTEM-1D',
      susceptible: false,
      rules: [{ columnID: 'blaTEM-1D', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'blaTEM-1D', value: '0' }],
    },
  ],
  Azithromycin: [
    // {
    //   name: 'acrB_R717Q + acrB_R717L',
    //   susceptible: false,
    //   rules: [
    //     { columnID: 'azith_pred_pheno', value: 'AzithR' },
    //     { columnID: 'acrB_R717Q', value: '1' },
    //     { columnID: 'acrB_R717L', value: '1' },
    //   ],
    // },
    {
      name: 'acrB_R717Q',
      susceptible: false,
      rules: [
        // { columnID: 'azith_pred_pheno', value: 'AzithR' },
        { columnID: 'acrB_R717Q', value: '1' },
        // { columnID: 'acrB_R717L', value: '0' },
      ],
    },
    {
      name: 'acrB_R717L',
      susceptible: false,
      rules: [
        // { columnID: 'azith_pred_pheno', value: 'AzithR' },
        { columnID: 'acrB_R717L', value: '1' },
        // { columnID: 'acrB_R717Q', value: '0' },
      ],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'azith_pred_pheno', value: 'AzithS' }],
    },
  ],
  Chloramphenicol: [
    // {
    //   name: 'catA1 + cmlA',
    //   susceptible: false,
    //   rules: [
    //     { columnID: 'chloramphenicol_category', value: 'ChlR' },
    //     { columnID: 'catA1', value: '1' },
    //     { columnID: 'cmlA', value: '1' },
    //   ],
    // },
    {
      name: 'catA1',
      susceptible: false,
      rules: [
        { columnID: 'chloramphenicol_category', value: 'ChlR' },
        { columnID: 'catA1', value: '1' },
        // { columnID: 'cmlA', value: '0' },
      ],
    },
    {
      name: 'cmlA',
      susceptible: false,
      rules: [
        { columnID: 'chloramphenicol_category', value: 'ChlR' },
        { columnID: 'cmlA', value: '1' },
        // { columnID: 'catA1', value: '0' },
      ],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'chloramphenicol_category', value: 'ChlS' }],
    },
  ],
  // 'Co-trimoxazole': [
  // 'Trimethoprim-sulfamethoxazole': [
  //   {
  //     name: 'dfrA7 + dfrA14 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '1' },
  //       { columnID: 'dfrA14', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA7 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '1' },
  //       { columnID: 'dfrA14', value: '0' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA7 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '1' },
  //       { columnID: 'dfrA14', value: '0' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA7 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '1' },
  //       { columnID: 'dfrA14', value: '0' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA14 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '0' },
  //       { columnID: 'dfrA14', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA14 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '0' },
  //       { columnID: 'dfrA14', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA14 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA7', value: '0' },
  //       { columnID: 'dfrA14', value: '1' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA1 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA1', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA1 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA1', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA1', value: '1' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA5 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA5', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA5 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA5', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA5 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA5', value: '1' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA15 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA15', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA15 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA15', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA15 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA15', value: '1' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA17 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA17', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA17 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA17', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA17 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA17', value: '1' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA18 + sul1 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA18', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA18 + sul1',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA18', value: '1' },
  //       { columnID: 'sul1', value: '1' },
  //       { columnID: 'sul2', value: '0' },
  //     ],
  //   },
  //   {
  //     name: 'dfrA18 + sul2',
  //     susceptible: false,
  //     rules: [
  //       { columnID: 'co_trim', value: '1' },
  //       { columnID: 'dfrA18', value: '1' },
  //       { columnID: 'sul1', value: '0' },
  //       { columnID: 'sul2', value: '1' },
  //     ],
  //   },
  //   {
  //     name: 'None',
  //     susceptible: true,
  //     rules: [{ columnID: 'co_trim', value: '0' }],
  //   },
  // ],
  Ceftriaxone: [
    {
      name: 'blaCTX-M-15',
      susceptible: false,
      rules: [
        { columnID: 'ESBL_category', value: 'ESBL' },
        { columnID: 'blaCTX-M-15_23', value: '1' },
      ],
    },
    {
      name: 'blaOXA-7',
      susceptible: false,
      rules: [
        { columnID: 'ESBL_category', value: 'ESBL' },
        { columnID: 'blaOXA-7', value: '1' },
      ],
    },
    {
      name: 'blaSHV-12',
      susceptible: false,
      rules: [
        { columnID: 'ESBL_category', value: 'ESBL' },
        { columnID: 'blaSHV-12', value: '1' },
      ],
    },
    {
      name: 'blaCTX-M-55',
      susceptible: false,
      rules: [
        { columnID: 'ESBL_category', value: 'ESBL' },
        { columnID: 'blaCTX-M-55', value: '1' },
      ],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'ESBL_category', value: 'Non-ESBL' }],
    },
  ],
  // 'Fluoroquinolones (CipNS)': [
  Ciprofloxacin: [
    {
      name: 'qnrS',
      susceptible: false,
      rules: [{ columnID: 'qnrS', value: '1' }],
    },
    {
      name: 'qnrB',
      susceptible: false,
      rules: [{ columnID: 'qnrB', value: '1' }],
    },
    {
      name: 'qnrD',
      susceptible: false,
      rules: [{ columnID: 'qnrD', value: '1' }],
    },
    {
      name: 'gyrA_D87G',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D87G', value: '1' }],
    },
    {
      name: 'gyrA_D87N',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D87N', value: '1' }],
    },
    {
      name: 'gyrA_D87V',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D87V', value: '1' }],
    },
    {
      name: 'gyrA_D87Y',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D87Y', value: '1' }],
    },
    {
      name: 'gyrA_D87A',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D87A', value: '1' }],
    },
    {
      name: 'gyrA_S83F',
      susceptible: false,
      rules: [{ columnID: 'gyrA_S83F', value: '1' }],
    },
    {
      name: 'gyrA_S83Y',
      susceptible: false,
      rules: [{ columnID: 'gyrA_S83Y', value: '1' }],
    },
    {
      name: 'gyrB_S464F',
      susceptible: false,
      rules: [{ columnID: 'gyrB_S464F', value: '1' }],
    },
    {
      name: 'parC_S80I',
      susceptible: false,
      rules: [{ columnID: 'parC_S80I', value: '1' }],
    },
    {
      name: 'parC_S80R',
      susceptible: false,
      rules: [{ columnID: 'parC_S80R', value: '1' }],
    },
    {
      name: 'parC_E84G',
      susceptible: false,
      rules: [{ columnID: 'parC_E84G', value: '1' }],
    },
    {
      name: 'parC_E84K',
      susceptible: false,
      rules: [{ columnID: 'parC_E84K', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: 'qnrS', value: '0' },
        { columnID: 'qnrB', value: '0' },
        { columnID: 'qnrD', value: '0' },
        { columnID: 'gyrA_D87G', value: '0' },
        { columnID: 'gyrA_D87N', value: '0' },
        { columnID: 'gyrA_D87V', value: '0' },
        { columnID: 'gyrA_D87Y', value: '0' },
        { columnID: 'gyrA_D87A', value: '0' },
        { columnID: 'gyrA_S83F', value: '0' },
        { columnID: 'gyrA_S83Y', value: '0' },
        { columnID: 'gyrB_S464F', value: '0' },
        { columnID: 'parC_S80I', value: '0' },
        { columnID: 'parC_S80R', value: '0' },
        { columnID: 'parC_E84G', value: '0' },
        { columnID: 'parC_E84K', value: '0' },
      ],
    },
  ],
  Sulfonamides: [
    // {
    //   name: 'sul1 + sul2',
    //   susceptible: false,
    //   rules: [
    //     { columnID: 'sul_any', value: '1' },
    //     { columnID: 'sul1', value: '1' },
    //     { columnID: 'sul2', value: '1' },
    //   ],
    // },
    {
      name: 'sul1',
      susceptible: false,
      rules: [
        // { columnID: 'sul_any', value: '1' },
        { columnID: 'sul1', value: '1' },
        // { columnID: 'sul2', value: '0' },
      ],
    },
    {
      name: 'sul2',
      susceptible: false,
      rules: [
        // { columnID: 'sul_any', value: '1' },
        { columnID: 'sul2', value: '1' },
        // { columnID: 'sul1', value: '0' },
      ],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'sul_any', value: '0' }],
    },
  ],
  Tetracycline: [
    {
      name: 'tetA(A)',
      susceptible: false,
      rules: [
        // { columnID: 'tetracycline_category', value: 'TetR' },
        { columnID: 'tetA(A)', value: '1' },
      ],
    },
    {
      name: 'tetA(B)',
      susceptible: false,
      rules: [
        // { columnID: 'tetracycline_category', value: 'TetR' },
        { columnID: 'tetA(B)', value: '1' },
      ],
    },
    {
      name: 'tetA(C)',
      susceptible: false,
      rules: [
        // { columnID: 'tetracycline_category', value: 'TetR' },
        { columnID: 'tetA(C)', value: '1' },
      ],
    },
    {
      name: 'tetA(D)',
      susceptible: false,
      rules: [
        // { columnID: 'tetracycline_category', value: 'TetR' },
        { columnID: 'tetA(D)', value: '1' },
      ],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'tetracycline_category', value: 'TetS' }],
    },
  ],
  Trimethoprim: [
    // {
    //   name: 'dfrA7 + dfrA14',
    //   susceptible: false,
    //   rules: [
    //     { columnID: 'dfra_any', value: '1' },
    //     { columnID: 'dfrA7', value: '1' },
    //     { columnID: 'dfrA14', value: '1' },
    //   ],
    // },
    {
      name: 'dfrA7',
      susceptible: false,
      rules: [
        // { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA7', value: '1' },
        // { columnID: 'dfrA14', value: '0' },
      ],
    },
    {
      name: 'dfrA14',
      susceptible: false,
      rules: [
        // { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA14', value: '1' },
        // { columnID: 'dfrA7', value: '0' },
      ],
    },
    {
      name: 'dfrA1',
      susceptible: false,
      rules: [
        // { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA1', value: '1' },
        // { columnID: 'dfrA14', value: '0' },
        // { columnID: 'dfrA7', value: '0' },
      ],
    },
    {
      name: 'dfrA5',
      susceptible: false,
      rules: [
        // { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA5', value: '1' },
        // { columnID: 'dfrA14', value: '0' },
        // { columnID: 'dfrA7', value: '0' },
      ],
    },
    {
      name: 'dfrA15',
      susceptible: false,
      rules: [
        // { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA15', value: '1' },
        // { columnID: 'dfrA14', value: '0' },
        // { columnID: 'dfrA7', value: '0' },
      ],
    },
    {
      name: 'dfrA17',
      susceptible: false,
      rules: [
        { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA17', value: '1' },
        // { columnID: 'dfrA14', value: '0' },
        // { columnID: 'dfrA7', value: '0' },
      ],
    },
    {
      name: 'dfrA18',
      susceptible: false,
      rules: [
        // { columnID: 'dfra_any', value: '1' },
        { columnID: 'dfrA18', value: '1' },
        // { columnID: 'dfrA14', value: '0' },
        // { columnID: 'dfrA7', value: '0' },
      ],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'dfra_any', value: '0' }],
    },
  ],
};
export const drugClassesRulesST = {
  ...drugClassesRulesSTHeatMap,
  // // MDR: [
  // //   {
  // //     name: 'MDR',
  // //     susceptible: false,
  // //     rules: [{ columnID: 'MDR', value: 'MDR' }],
  // //   },
  // //   {
  // //     name: 'Non-MDR',
  // //     susceptible: true,
  // //     rules: [{ columnID: 'MDR', value: '-' }],
  // //   },
  // // ],
  // // XDR: [
  // //   {
  // //     name: 'XDR',
  // //     susceptible: false,
  // //     rules: [{ columnID: 'XDR', value: 'XDR' }],
  // //   },
  // //   {
  // //     name: 'Non-XDR',
  // //     susceptible: true,
  // //     rules: [{ columnID: 'XDR', value: '-' }],
  // //   },
  // ],
  Pansusceptible: [
    {
      name: 'Pansusceptible (no AMR markers)',
      susceptible: true,
      rules: [{ columnID: 'amr_category', value: 'No AMR detected' }],
    },
    {
      name: 'One or more AMR markers',
      susceptible: false,
      rules: [{ columnID: 'amr_category', value: 'No AMR detected' }], // This rule is read different in the filters
    },
  ],
};

export const drugClassesRulesNG = {
  Azithromycin: [
    {
      name: '23S_rDNA_a2045g',
      susceptible: false,
      rules: [{ columnID: '23S_rDNA_a2045g', value: '1' }],
    },
    {
      name: 'mtrR_promoter_a-57del',
      susceptible: false,
      rules: [{ columnID: 'mtrR_promoter_a-57del', value: '1' }],
    },
    {
      name: 'mtrR_G45D',
      susceptible: false,
      rules: [{ columnID: 'mtrR_G45D', value: '1' }],
    },
    {
      name: 'mtrC_disrupted',
      susceptible: false,
      rules: [{ columnID: 'mtrC_disrupted', value: '1' }],
    },
    {
      name: '23S_rDNA_c2597t',
      susceptible: false,
      rules: [{ columnID: '23S_rDNA_c2597t', value: '1' }],
    },
    {
      name: 'mtrR_A39T',
      susceptible: false,
      rules: [{ columnID: 'mtrR_A39T', value: '1' }],
    },
    {
      name: 'mtrD_mosaic_2',
      susceptible: false,
      rules: [{ columnID: 'mtrD_mosaic_2', value: '1' }],
    },
    {
      name: 'mtrR_promoter_mosaic_2',
      susceptible: false,
      rules: [{ columnID: 'mtrR_promoter_mosaic_2', value: '1' }],
    },
    {
      name: 'rplD_G70D',
      susceptible: false,
      rules: [{ columnID: 'rplD_G70D', value: '1' }],
    },
    {
      name: 'rplV_----90ARAK',
      susceptible: false,
      rules: [{ columnID: 'rplV_----90ARAK', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: '23S_rDNA_a2045g', value: '0' },
        { columnID: 'mtrR_promoter_a-57del', value: '0' },
        { columnID: 'mtrR_G45D', value: '0' },
        { columnID: 'mtrC_disrupted', value: '0' },
        { columnID: '23S_rDNA_c2597t', value: '0' },
        { columnID: 'mtrR_A39T', value: '0' },
        { columnID: 'mtrD_mosaic_2', value: '0' },
        { columnID: 'mtrR_promoter_mosaic_2', value: '0' },
        { columnID: 'rplD_G70D', value: '0' },
        { columnID: 'rplV_----90ARAK', value: '0' },
      ],
    },
  ],
  Benzylpenicillin: [
    {
      name: 'mtrR_promoter_a-57del',
      susceptible: false,
      rules: [{ columnID: 'mtrR_promoter_a-57del', value: '1' }],
    },
    {
      name: 'penA_A501T',
      susceptible: false,
      rules: [{ columnID: 'penA_A501T', value: '1' }],
    },
    {
      name: 'penA_ins346D',
      susceptible: false,
      rules: [{ columnID: 'penA_ins346D', value: '1' }],
    },
    {
      name: 'ponA1_L421P',
      susceptible: false,
      rules: [{ columnID: 'ponA1_L421P', value: '1' }],
    },
    {
      name: 'porB1b_A121D',
      susceptible: false,
      rules: [{ columnID: 'porB1b_A121D', value: '1' }],
    },
    {
      name: 'porB1b_G120K',
      susceptible: false,
      rules: [{ columnID: 'porB1b_G120K', value: '1' }],
    },
    {
      name: 'mtrR_A39T',
      susceptible: false,
      rules: [{ columnID: 'mtrR_A39T', value: '1' }],
    },
    {
      name: 'penA_G542S',
      susceptible: false,
      rules: [{ columnID: 'penA_G542S', value: '1' }],
    },
    {
      name: 'mtrR_G45D',
      susceptible: false,
      rules: [{ columnID: 'mtrR_G45D', value: '1' }],
    },
    {
      name: 'penA_G545S',
      susceptible: false,
      rules: [{ columnID: 'penA_G545S', value: '1' }],
    },
    {
      name: 'penA_I312M',
      susceptible: false,
      rules: [{ columnID: 'penA_I312M', value: '1' }],
    },
    {
      name: 'penA_V316T',
      susceptible: false,
      rules: [{ columnID: 'penA_V316T', value: '1' }],
    },
    {
      name: 'blaTEM',
      susceptible: false,
      rules: [{ columnID: 'blaTEM', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: 'mtrR_promoter_a-57del', value: '0' },
        { columnID: 'blaTEM', value: '0' },
        { columnID: 'penA_V316T', value: '0' },
        { columnID: 'penA_A501T', value: '0' },
        { columnID: 'penA_ins346D', value: '0' },
        { columnID: 'ponA1_L421P', value: '0' },
        { columnID: 'porB1b_A121D', value: '0' },
        { columnID: 'porB1b_G120K', value: '0' },
        { columnID: 'mtrR_A39T', value: '0' },
        { columnID: 'penA_G542S', value: '0' },
        { columnID: 'mtrR_G45D', value: '0' },
        { columnID: 'penA_G545S', value: '0' },
        { columnID: 'penA_I312M', value: '0' },
      ],
    },
  ],
  Cefixime: [
    {
      name: 'penA.A501P',
      susceptible: false,
      rules: [{ columnID: 'penA.A501P', value: '1' }],
    },
    {
      name: 'penA.A311V',
      susceptible: false,
      rules: [{ columnID: 'penA.A311V', value: '1' }],
    },
    {
      name: 'penA.G545S',
      susceptible: false,
      rules: [{ columnID: 'penA.G545S', value: '1' }],
    },
    {
      name: 'penA.I312M',
      susceptible: false,
      rules: [{ columnID: 'penA.I312M', value: '1' }],
    },
    {
      name: 'penA.P551S',
      susceptible: false,
      rules: [{ columnID: 'penA.P551S', value: '1' }],
    },
    {
      name: 'penA.V316T',
      susceptible: false,
      rules: [{ columnID: 'penA.V316T', value: '1' }],
    },
    {
      name: 'mtrR.G45D',
      susceptible: false,
      rules: [{ columnID: 'mtrR.G45D', value: '1' }],
    },
    {
      name: 'mtrR.A39T',
      susceptible: false,
      rules: [{ columnID: 'mtrR.A39T', value: '1' }],
    },
    {
      name: 'penA_T483S',
      susceptible: false,
      rules: [{ columnID: 'penA_T483S', value: '1' }],
    },
    {
      name: 'penA_V316P',
      susceptible: false,
      rules: [{ columnID: 'penA_V316P', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: 'penA.A501P', value: '0' },
        { columnID: 'penA.G545S', value: '0' },
        { columnID: 'penA.I312M', value: '0' },
        { columnID: 'penA.V316T', value: '0' },
        { columnID: 'penA.P551S', value: '0' },
        { columnID: 'mtrR.G45D', value: '0' },
        { columnID: 'mtrR.A39T', value: '0' },
        { columnID: 'penA.A311V', value: '0' },
        { columnID: 'penA_T483S', value: '0' },
        { columnID: 'penA_V316P', value: '0' },
      ],
    },
  ],
  Ceftriaxone: [
    {
      name: 'penA.A501P',
      susceptible: false,
      rules: [{ columnID: 'penA.A501P', value: '1' }],
    },
    {
      name: 'penA.G545T',
      susceptible: false,
      rules: [{ columnID: 'penA.G545T', value: '1' }],
    },
    {
      name: 'penA.I312M',
      susceptible: false,
      rules: [{ columnID: 'penA.I312M', value: '1' }],
    },
    {
      name: 'penA.V316T',
      susceptible: false,
      rules: [{ columnID: 'penA.V316T', value: '1' }],
    },
    {
      name: 'penA.A501V',
      susceptible: false,
      rules: [{ columnID: 'penA.A501V', value: '1' }],
    },
    {
      name: 'penA.G542S',
      susceptible: false,
      rules: [{ columnID: 'penA.G542S', value: '1' }],
    },
    {
      name: 'penA.insV346D',
      susceptible: false,
      rules: [{ columnID: 'penA.insV346D', value: '1' }],
    },
    {
      name: 'penA_G545S',
      susceptible: false,
      rules: [{ columnID: 'penA_G545S', value: '1' }],
    },
    {
      name: 'penA_T483S',
      susceptible: false,
      rules: [{ columnID: 'penA_T483S', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: 'penA.A501P', value: '0' },
        { columnID: 'penA.G545S', value: '0' },
        { columnID: 'penA.I312M', value: '0' },
        { columnID: 'penA.V316T', value: '0' },
        { columnID: 'penA.A501V', value: '0' },
        { columnID: 'penA.G542S', value: '0' },
        { columnID: 'penA.insV346D', value: '0' },
        { columnID: 'penA_G545S', value: '0' },
        { columnID: 'penA_T483S', value: '0' },
      ],
    },
  ],
  Ciprofloxacin: [
    {
      name: 'gyrA_D95G',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D95G', value: '1' }],
    },
    {
      name: 'parC_S87I',
      susceptible: false,
      rules: [{ columnID: 'parC_S87I', value: '1' }],
    },
    {
      name: 'gyrA_S91F',
      susceptible: false,
      rules: [{ columnID: 'gyrA_S91F', value: '1' }],
    },
    {
      name: 'gyrA_D95N',
      susceptible: false,
      rules: [{ columnID: 'gyrA_D95N', value: '1' }],
    },
    {
      name: 'parC_S87R',
      susceptible: false,
      rules: [{ columnID: 'parC_S87R', value: '1' }],
    },
    {
      name: 'parC_S88P',
      susceptible: false,
      rules: [{ columnID: 'parC_S88P', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: 'gyrA_D95G', value: '0' },
        { columnID: 'parC_S87I', value: '0' },
        { columnID: 'gyrA_S91F', value: '0' },
        { columnID: 'gyrA_D95N', value: '0' },
        { columnID: 'parC_S87R', value: '0' },
        { columnID: 'parC_S88P', value: '0' },
      ],
    },
  ],
  Spectinomycin: [
    {
      name: '16S_rDNA_c1184t',
      susceptible: false,
      rules: [{ columnID: '16S_rDNA_c1184t', value: '1' }],
    },
    {
      name: 'rpsE_T24P',
      susceptible: false,
      rules: [{ columnID: 'rpsE_T24P', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: '16S_rDNA_c1184t', value: '0' },
        { columnID: 'rpsE_T24P', value: '0' },
      ],
    },
  ],
  Sulfonamides: [
    {
      name: 'folP_R228S',
      susceptible: false,
      rules: [{ columnID: 'folP_R228S', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [{ columnID: 'folP_R228S', value: '0' }],
    },
  ],
  Tetracycline: [
    {
      name: 'mtrR_promoter_a-57del',
      susceptible: false,
      rules: [{ columnID: 'mtrR_promoter_a-57del', value: '1' }],
    },
    {
      name: 'rpsJ_V57M',
      susceptible: false,
      rules: [{ columnID: 'rpsJ_V57M', value: '1' }],
    },
    {
      name: 'mtrR_A39T',
      susceptible: false,
      rules: [{ columnID: 'mtrR_A39T', value: '1' }],
    },
    {
      name: 'mtrR_G45D',
      susceptible: false,
      rules: [{ columnID: 'mtrR_G45D', value: '1' }],
    },
    {
      name: 'tetM',
      susceptible: false,
      rules: [{ columnID: 'tetM', value: '1' }],
    },
    {
      name: 'None',
      susceptible: true,
      rules: [
        { columnID: 'mtrR_promoter_a-57del', value: '0' },
        { columnID: 'rpsJ_V57M', value: '0' },
        { columnID: 'mtrR_A39T', value: '0' },
        { columnID: 'mtrR_G45D', value: '0' },
        { columnID: 'tetM', value: '0' },
      ],
    },
  ],
};

// TO DO: ADD RULES (USE GONO AS REFERENCE)
// export const drugClassesRulesINTS = {};
// export const drugClassesRulesSHIGE = {};
// export const drugClassesRulesDECOLI = {};
// export const drugClassesRulesECOLI = {};
// export const drugClassesRulesSENTERICA = {};

// Sentericaints INTS
// Drug combination rules for non-typhoidal Salmonella (senterica + sentericaints)
// Data from Enterobase, AMR genes identified by AMRFinderPlus
// QUINOLONE field contains gene/class names from AMRFinderPlus (e.g., "QUINOLONE", "aac(6')-Ib-cr;gyrA_D87Y")
// export const drugRulesINTS = [
//   { key: 'Aminoglycosides', columnID: 'AMINOGLYCOSIDE', values: ['GENTAMICIN', 'AMINOGLYCOSIDE'] },
//   { key: 'Ampicillin', columnID: 'BETA-LACTAM', values: ['BETA-LACTAM'] },
//   { key: 'Azithromycin', columnID: 'MACROLIDE', values: ['mph(A)', 'acrB_R717L'] },
//   { key: 'Carbapenems', columnID: 'BETA-LACTAM', values: ['CARBAPENEM'] },
//   { key: 'Chloramphenicol', columnID: 'PHENICOL', values: ['CHLORAMPHENICOL'] },
//   { key: 'Ciprofloxacin', columnID: 'QUINOLONE', values: ['QUINOLONE'], legends: 'Ciprofloxacin (any quinolone resistance)' },
//   { key: 'Colistin', columnID: 'COLISTIN', values: ['COLISTIN'] },
//   { key: 'ESBL', columnID: 'BETA-LACTAM', values: ['CEPHALOSPORIN'] },
//   { key: 'Sulfamethoxazole', columnID: 'SULFONAMIDE', values: ['SULFONAMIDE'] },
//   { key: 'Tetracycline', columnID: 'TETRACYCLINE', values: ['TETRACYCLINE'] },
//   { key: 'Trimethoprim', columnID: 'TRIMETHOPRIM', values: ['TRIMETHOPRIM'] },

// {
//   key: 'Pansusceptible',
//   requirements: [
//     { columnID: 'AMINOGLYCOSIDE', values: ['-'] },
//     { columnID: 'BETA-LACTAM', values: ['-'] },
//     { columnID: 'SULFONAMIDE', values: ['-'] },
//     { columnID: 'TETRACYCLINE', values: ['-'] },
//     { columnID: 'QUINOLONE', values: ['-'] },
//     { columnID: 'MACROLIDE', values: ['-'] },
//     { columnID: 'COLISTIN', values: ['-'] },
//     { columnID: 'TRIMETHOPRIM', values: ['-'] },
//     { columnID: 'PHENICOL', values: ['-'] },
//   ],
// },
// ];

// Drug combination rules for NTS — MDR, XDR, CipNS, CipR, QRDR mutations
// These are computed client-side from the raw Enterobase data fields
// Applied in getYearsData (filters.js) via calculateDrugStatsINTSCombinations
// Drug combination definitions for NTS — Reference: Van Puyvelde et al. 2023 Nat Commun (doi:10.1038/s41467-023-41152-6)
// export const drugCombinationRulesINTS = {
//   // CipNS: ciprofloxacin non-susceptible (MIC ≥0.06 mg/L)
//   // Due to presence of ≥1 qnr gene OR ≥1 QRDR mutation in gyrA/parC/gyrB
//   CipNS: { key: 'CipNS', legends: 'Ciprofloxacin (non-susceptible)' },
//   // CipR: ciprofloxacin resistant (MIC ≥0.5 mg/L)
//   // Due to presence of multiple mutations and/or genes (≥2 QRDR mutations, OR QRDR + qnr/aac(6')-Ib-cr)
//   CipR: { key: 'CipR', legends: 'Ciprofloxacin (resistant)' },
//   // QRDR mutations: presence of any gyrA/gyrB/parC/parE mutation
//   QRDR: { key: 'QRDR mutations', legends: 'QRDR mutations' },
//   // MDR: resistant to ampicillin + chloramphenicol + trimethoprim-sulfamethoxazole
//   MDR: { key: 'MDR', legends: 'Multidrug resistant (MDR)' },
//   // XDR: MDR plus resistant to either (i) ciprofloxacin AND ceftriaxone, OR (ii) azithromycin AND ceftriaxone
//   XDR: { key: 'XDR', legends: 'Extensively drug resistant (XDR)' },
//   // PDR: MDR plus resistant to ciprofloxacin + azithromycin + ceftriaxone
//   PDR: { key: 'PDR', legends: 'Pan-drug resistant (PDR)' },
// };

// Used for senterica and sentericaints both
// export const statKeysINTS = [
//   { name: 'Aminoglycosides', column: 'AMINOGLYCOSIDE', key: ['GENTAMICIN', 'AMINOGLYCOSIDE'], resistanceView: true },
//   { name: 'Ampicillin', column: 'BETA-LACTAM', key: 'BETA-LACTAM', resistanceView: true },
//   { name: 'Azithromycin', column: 'MACROLIDE', key: ['mph(A)', 'acrB_R717L'], resistanceView: true },
//   { name: 'Carbapenems', column: 'BETA-LACTAM', key: 'CARBAPENEM', resistanceView: true },
//   { name: 'Chloramphenicol', column: 'PHENICOL', key: 'CHLORAMPHENICOL', resistanceView: true },
//   { name: 'Ciprofloxacin', column: 'QUINOLONE', key: 'QUINOLONE', resistanceView: true },
//   { name: 'Colistin', column: 'COLISTIN', key: 'COLISTIN', resistanceView: true },
//   { name: 'ESBL', column: 'BETA-LACTAM', key: 'CEPHALOSPORIN', resistanceView: true },
//   { name: 'Sulfamethoxazole', column: 'SULFONAMIDE', key: 'SULFONAMIDE', resistanceView: true },
//   { name: 'Tetracycline', column: 'TETRACYCLINE', key: 'TETRACYCLINE', resistanceView: true },
//   { name: 'Trimethoprim', column: 'TRIMETHOPRIM', key: 'TRIMETHOPRIM', resistanceView: true },
//   // Drug combinations — computed client-side in getYearsData from QUINOLONE field parsing
//   // CipNS: any quinolone resistance mechanism (single QRDR mutation OR qnr gene)
//   { name: 'CipNS', column: '_computed', key: 'CipNS', resistanceView: true, computed: true },
//   // CipR: ≥2 QRDR mutations, OR QRDR + qnr/aac(6')-Ib-cr (high-level resistance)
//   { name: 'CipR', column: '_computed', key: 'CipR', resistanceView: true, computed: true },
//   // QRDR mutations: count of genomes with any gyrA/gyrB/parC/parE mutation
//   { name: 'QRDR mutations', column: '_computed', key: 'QRDR mutations', resistanceView: true, computed: true },
//   // MDR: Ampicillin + Chloramphenicol + Trimethoprim-Sulfamethoxazole
//   { name: 'MDR', column: '_computed', key: 'MDR', resistanceView: true, computed: true },
//   // XDR: MDR + (Ciprofloxacin + Ceftriaxone) OR (Azithromycin + Ceftriaxone)
//   { name: 'XDR', column: '_computed', key: 'XDR', resistanceView: true, computed: true },
//   // PDR: MDR + Ciprofloxacin + Azithromycin + Ceftriaxone
//   { name: 'PDR', column: '_computed', key: 'PDR', resistanceView: true, computed: true },
//   {
//     name: 'Pansusceptible',
//     column: drugRulesINTS.find(x => x.key === 'Pansusceptible').requirements.map(x => x.columnID),
//     key: '-',
//     resistanceView: true,
//   },
// ];

// Used for shige, ecoli and decoli
// Shared drug rules for ecoli, decoli, shige, senterica, sentericaints.
// Definitions follow https://amrnet.readthedocs.io/en/latest/pathogen.html
//
// Rule shape:
//   { column, value, equal }            — equal=true: cell == value; equal=false: cell != value (+ not empty)
//   { column, match: <regex source> }   — cell contains a gene matching the regex (semicolon-split)
// every: true  → ALL rules must pass  (AND)
// every: false → ANY rule may pass    (OR)

// Gene name patterns used for within-column classification of the shared
// `Beta-lactam` column (which merges Penicillin/Carbapenemase/ESBL).
export const BETA_LACTAM_CARBAPENEMASE_RE =
  '^bla(KPC|NDM|IMP|VIM|GES|SPM|IMI|SME|FRI|OXA-(23|24|40|48|58|72|162|181|204|232|244|252|436|484|517|519|538|538a|681))(\\b|[-_])';
export const BETA_LACTAM_ESBL_RE =
  '^bla(CTX-M|SHV-(2|5|12|14|18|27|28|30|31|32|33|38|52|55|56|57|60|73|76|79|106|115|120|128|129|133|137|148|180)|TEM-(3|4|5|6|7|8|9|10|11|12|15|16|17|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50|51|52|53|54|55|56|57|58|59|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79|80|81|82|83|84|85|86|87|88|89|90|91|92|93|94|95|96|97|98|99|100|101|102|103|104|105|106|107|108|109|110|111|112|113|114|115|116|117|118|119|120|121|122|123|124|125|126|127|128|129|130|131|132|133|134|135|136|137|138|139|140|141|142|143|144|145|146|147|148|149|150|151|152|153|154|155|156|157|158|159|160|161|162|163|164|165|166|167|168|169|170|171|172|173|174|175|176|177|178|179|180|181|182|183|184|185|186|187|188|189|190|191|192|193|194|195|196|197|198|199|200)|CMY|DHA|ACC|FOX|MOX|LAT|MIR|ACT|CFE|OXY-2|OXY-5|PER|VEB|BES|TLA|SFO|BEL)(\\b|[-_])';
export const MACROLIDE_RESISTANCE_RE = '^(mph\\(A\\)|acrB_R717)';

// Shared "≥1 marker in column" drug rules used by both Shigella/E. coli
// and non-typhoidal Salmonella (senterica / sentericaints).
// PmrB substitutions that track E. coli phylogeny rather than colistin
// resistance, so a genome carrying only these is NOT counted as resistant.
// Butters et al. 2024 (Microbiol Spectr 12(10):e00532-24,
// doi:10.1128/spectrum.00532-24) screened >16,000 genomes: Y358N is carried by
// 98.2% of phylogroup B1, 98.1% of C and 99.8% of ST11/ST335, and E123D is
// found only in B2, while colistin MICs in isolates carrying either were no
// higher than in isolates without them. The paper names AMRfinderplus as the
// tool that reports both as putative colistin resistance. Acquired mcr genes
// and every other pmrB substitution still count — V161G in particular is
// resistance-associated (Quesada et al. 2015).
const PMRB_PHYLOGENETIC = ['pmrB_Y358N', 'pmrB_E123D'];

// glpT_E448K is wildtype and does not confer fosfomycin resistance.
const FOSFOMYCIN_WILDTYPE = ['glpT_E448K'];

// Markers a genome may carry without being called resistant for that class,
// keyed by drug-class column. Exported so the few places that read the
// columns directly, instead of going through these rules, agree with them.
export const WILDTYPE_MARKERS = {
  Colistin: PMRB_PHYLOGENETIC,
  Fosfomycin: FOSFOMYCIN_WILDTYPE,
};

const ECOLI_COMMON_RULES = [
  {
    name: 'Aminoglycosides',
    resistanceView: true,
    rules: [{ column: 'Aminoglycoside', value: '-', equal: false }],
    every: true,
  },
  {
    name: 'Chloramphenicol',
    resistanceView: true,
    rules: [{ column: 'Phenicol', value: '-', equal: false }],
    every: true,
  },
  {
    name: 'Colistin',
    resistanceView: true,
    rules: [{ column: 'Colistin', value: '-', equal: false, excludeGenes: PMRB_PHYLOGENETIC }],
    every: true,
  },
  // glpT_E448K is wildtype and does NOT confer fosfomycin resistance —
  // exclude it from the marker count even though AMRfinderplus reports it.
  {
    name: 'Fosfomycin',
    resistanceView: true,
    rules: [{ column: 'Fosfomycin', value: '-', equal: false, excludeGenes: FOSFOMYCIN_WILDTYPE }],
    every: true,
  },
  {
    name: 'Tetracycline',
    resistanceView: true,
    rules: [{ column: 'Tetracycline', value: '-', equal: false }],
    every: true,
  },
  {
    name: 'Trimethoprim',
    resistanceView: true,
    rules: [{ column: 'Trimethoprim', value: '-', equal: false }],
    every: true,
  },

  // ── Beta-lactam drugs (parse gene names in the Beta-lactam column) ──
  {
    name: 'Ampicillin',
    resistanceView: true,
    rules: [{ column: 'Beta-lactam', value: '-', equal: false }],
    every: true,
  },
  {
    name: 'Carbapenems',
    resistanceView: true,
    rules: [{ column: 'Beta-lactam', match: BETA_LACTAM_CARBAPENEMASE_RE }],
    every: true,
  },
  {
    name: 'ESBL',
    resistanceView: true,
    rules: [
      { column: 'Beta-lactam', match: BETA_LACTAM_ESBL_RE },
      { column: 'Beta-lactam', match: BETA_LACTAM_CARBAPENEMASE_RE },
    ],
    every: false,
  },

  // ── Macrolide: specific genes only (mph(A) or acrB_R717) ──
  {
    name: 'Macrolide',
    resistanceView: true,
    rules: [{ column: 'Macrolide', match: MACROLIDE_RESISTANCE_RE }],
    every: true,
  },

  // ── Multi-column AND rule ──
  {
    name: 'Trimethoprim-Sulfamethoxazole',
    resistanceView: true,
    rules: [
      { column: 'Trimethoprim', value: '-', equal: false },
      { column: 'Sulfonamide', value: '-', equal: false },
    ],
    every: true,
  },
];

// Pansusceptible: no AMR markers in any column.
// Fosfomycin excludes the wildtype SNP glpT_E448K, and Colistin excludes the
// two phylogenetic PmrB substitutions, so rows carrying only those markers
// still count as susceptible.
const ECOLI_PAN_RULE = {
  name: 'Pansusceptible',
  resistanceView: true,
  rules: [
    ...[
      'Aminoglycoside',
      'Phenicol',
      'Quinolone',
      'Tetracycline',
      'Trimethoprim',
      'Beta-lactam',
      'Macrolide',
      'Sulfonamide',
    ].map(col => ({ column: col, value: '-', equal: true })),
    { column: 'Fosfomycin', value: '-', equal: true, excludeGenes: FOSFOMYCIN_WILDTYPE },
    { column: 'Colistin', value: '-', equal: true, excludeGenes: PMRB_PHYLOGENETIC },
  ],
  every: true,
};

// All ECOLI-family organisms (ecoli / decoli / shige / senterica /
// sentericaints) share this Ciprofloxacin definition list — the Quinolone
// column is parsed gene-by-gene via countQuinoloneMarkers:
// - CipNS (non-susceptible) = ≥1 quinolone determinant (QRDR mutation OR qnr).
//   Genotype equivalent of the ECOFF NWT threshold; one determinant is enough.
// - CipR  (resistant)       = ≥2 determinants from different loci (e.g. gyrA+parC,
//   two gyrA mutations at different codons, gyrA+qnr).
// IMPORTANT — the determinant matcher is organism-scoped (in countQuinoloneMarkers):
//   • E. coli / Shigella / decoli (reviewer's strict rule): count gyrA & parC QRDR
//     mutations + qnr genes; gyrB/parE and aac(6')-Ib-cr are EXCLUDED (aac(6')-Ib-cr
//     alone is wildtype + S, ECO1001).
//   • Salmonella (senterica / sentericaints): unchanged broader matcher (gyrA/B +
//     parC/E + aac(6')-Ib-cr) until a Salmonella-specific spec is provided.
// Both are computed per-record in getECOLIDrugClassData via that helper.
// MDR by Magiorakos category count. Computed like the Ciprofloxacin entries —
// no column of its own — and placed after the drugs so the order reads
// drugs, MDR, (XDR), Pansusceptible, which is what the March review asked for.
//
// Only E. coli and diarrhoeagenic E. coli carry it in this family. Magiorakos
// scopes its Enterobacteriaceae table explicitly: "Streptococcus pneumoniae,
// Salmonella spp., Shigella spp. and Neisseria gonorrhoeae were excluded."
// Applying the Enterobacteriaceae category count to Shigella or to either
// Salmonella dashboard would be using the definition outside the organisms its
// authors scoped it to, which is what Kat raised in the December 2026 review,
// so those three lists leave it out. Shigella still reports its own XDR, which
// is a published clinical definition rather than a category count.
const ECOLI_MDR_RULE = { name: 'MDR', resistanceView: true, computed: true, classCount: true, rules: [] };

// The per-drug entries the whole family shares, in name order. The lists below
// differ only in which verdicts they append.
const ECOLI_FAMILY_DRUGS = [
  ...[
    ...ECOLI_COMMON_RULES,
    { name: 'Ciprofloxacin NS', resistanceView: true, computed: true, rules: [{ column: 'Quinolone' }], every: true },
    { name: 'Ciprofloxacin R', resistanceView: true, computed: true, rules: [{ column: 'Quinolone' }], every: true },
    // Combined Ciprofloxacin (≥1 marker in Quinolone col). Intentionally omits
    // `resistanceView` so the prevalence-oriented views (main map legend,
    // BubbleGeographicGraph in 'resistance' mode, CooccurrenceGraph, etc.) keep
    // showing CipNS and CipR separately. The marker-oriented views
    // (MarkerTrendsGraph, BubbleHeatmapGraph2, RadarProfileGraph, and the
    // 'determinant' mode of BubbleGeographicGraph) opt in to this single entry.
    { name: 'Ciprofloxacin', computed: true, rules: [{ column: 'Quinolone' }], every: true },
  ].sort((a, b) => a.name.localeCompare(b.name)),
];

// Non-typhoidal and invasive non-typhoidal Salmonella: the drugs and
// Pansusceptible, no MDR. See ECOLI_MDR_RULE above for why.
export const statKeysSalmonella = [...ECOLI_FAMILY_DRUGS, ECOLI_PAN_RULE];

// E. coli and diarrhoeagenic E. coli: Enterobacteriaceae, which Magiorakos does
// cover, so these two keep MDR. Named for both because the three lists used to
// be one — prior divergence (a single "Ciprofloxacin" drug using
// `Quinolone !== '-'`) let non-specific markers slip through — but Shigella has
// had its own list since the 7 Dec 2026 meeting and no longer reads this one.
export const statKeysEcoliShige = [...ECOLI_FAMILY_DRUGS, ECOLI_MDR_RULE, ECOLI_PAN_RULE];

// ── Shigella: XDR ───────────────────────────────────────────────────────────
// Agreed at the 7 Dec 2026 meeting as an interim category named 'Difficult to
// treat' while the Shigella genomics working group settled a consensus XDR
// definition; it is labelled 'XDR' by the project owner's decision, with the
// definition unchanged. It follows the published clinical definition -
// non-susceptible to an extended-spectrum cephalosporin AND a fluoroquinolone
// AND a macrolide - mapped onto variables we already compute:
//   ESBL             blaCTX-M / ESBL-type SHV or TEM / AmpC, or a carbapenemase
//                    (which also removes the 3GCs) - the ESBL entry above
//   Ciprofloxacin R  >=2 quinolone determinants - the CipR threshold
//   Macrolide        mph(A) or acrB_R717 - the Macrolide entry above
// All three are required. It is `computed` because CipR is a count of markers
// rather than a column test, so the combination cannot be expressed as a rules
// array; the evaluation lives in isShigellaXDR() in filters.js. The
// `rules` here name the columns it reads, for the views that inspect them.
//
// Naming it 'XDR' also brings it under COMPOUND_FLAGS in util/resistance.js,
// which is correct: it is a summary verdict over three drugs, not a drug, so
// the co-occurrence matrix and the per-class rates should withhold it rather
// than plot it against its own components.
export const SHIGE_XDR = 'XDR';

const SHIGE_DTR_RULE = {
  name: SHIGE_XDR,
  resistanceView: true,
  computed: true,
  rules: [{ column: 'Beta-lactam' }, { column: 'Quinolone' }, { column: 'Macrolide' }],
  every: true,
};

// Shigella only: the drugs, then its own XDR, then Pansusceptible. XDR is a
// verdict over the drugs, not a drug, so it sits after them rather than sorting
// in among them. E. coli and diarrhoeagenic E. coli do not get it — the
// definition above was agreed for Shigella and the working group has not
// extended it — and Shigella does not get MDR; see ECOLI_MDR_RULE above.
export const statKeysShige = [...ECOLI_FAMILY_DRUGS, SHIGE_DTR_RULE, ECOLI_PAN_RULE];

// Backwards-compatible alias: `statKeysECOLI` used to be the only list. It
// points at the E. coli one, which is what the name says and what the call
// sites that still use it (the marker maps in resistance.js, drugsECOLI)
// expect. Resolve per organism through statKeysForOrganism where you can:
// Salmonella and Shigella no longer match this list.
export const statKeysECOLI = statKeysEcoliShige;

// Fallback for an organism with no list of its own. Same order as the rest:
// drugs first, then the verdicts over them, MDR, XDR, Pansusceptible.
export const statKeysOthers = [
  { name: 'ESBL', column: 'Bla_ESBL_acquired', key: '-' },
  // { name: 'Carbapenemase', column: 'Bla_Carb_acquired', key: '-' },
  { name: 'MDR', column: 'MDR', key: 'MDR' },
  { name: 'XDR', column: 'XDR', key: 'XDR' },
  { name: 'Pansusceptible', column: 'num_resistance_classes', key: '0' },
];

// ── MDR for S. aureus and S. pneumoniae ─────────────────────────────────────
// "Resistant to three or more drug classes", from the March 2026 review. Kat
// asked there whether "more than 3" meant three or four, and Natacha settled
// it: "yes you're right it is 3 or more". The same review removed Trimethoprim
// and Teicoplanin from the S. aureus dashboard, so neither appears in
// drugRulesSA and the exclusion needs no special case here.
//
// The count is over CLASSES, which is the whole reason this map exists. Four
// of the S. aureus drugs are aminoglycosides, so counting drug names would let
// a genome resistant to kanamycin, tobramycin and amikacin alone — one class,
// typically one determinant — read as MDR. Grouping them means it does not.
// Penicillin and methicillin are likewise one class, which matters because
// mecA removes essentially every beta-lactam at once.
//
// Each drug the dashboard scores must appear here, or it silently counts
// towards nothing; MDR_UNCLASSED_DRUGS in resistance.js is the guard for that.
export const MDR_CLASS_THRESHOLD = 3;

// Magiorakos et al. 2012 (Clin Microbiol Infect 18:268-281,
// doi:10.1111/j.1469-0691.2011.03570.x) remains the standard: Tan et al. 2026
// (JAC-AMR, doi:10.1093/jacamr/dlag205) reviewed 2,465 papers published up to
// August 2025 and found it still the most used definition by a wide margin,
// with no successor consensus — only a call for one. So it is what we apply.
//
// MDR is "non-susceptible to >=1 agent in >=3 antimicrobial categories", which
// is why these maps exist: the unit is the CATEGORY, not the drug. For
// K. pneumoniae, Trimethoprim, Sulfonamides and Trimethoprim-sulfamethoxazole
// are three of the twelve drugs but one category (folate pathway inhibitors),
// and counting drug names would let a genome with a single sul/dfr marker read
// as three-quarters of the way to MDR.
//
// Two caveats worth keeping in view:
//  - Magiorakos is an AST/phenotype definition. We infer phenotype from
//    genotype, which Tan et al. list as a recognised deviation. These numbers
//    are genotype-inferred, not AST-equivalent.
//  - It assumes the full category panel was tested. We score only the
//    categories AMRnet has determinants for, so XDR here means "all but two of
//    the categories we can score" — the literature's "possible XDR".
const ENTEROBACTERALES_CLASSES = {
  Aminoglycosides: 'Aminoglycosides',
  Ampicillin: 'Penicillins',
  Carbapenems: 'Carbapenems',
  Chloramphenicol: 'Phenicols',
  // Both thresholds are the fluoroquinolone category; the Set collapses them.
  'Ciprofloxacin NS': 'Fluoroquinolones',
  'Ciprofloxacin R': 'Fluoroquinolones',
  Colistin: 'Polymyxins',
  ESBL: 'Extended-spectrum cephalosporins',
  Fosfomycin: 'Phosphonic acids',
  Macrolide: 'Macrolides',
  Sulfonamides: 'Folate pathway inhibitors',
  Tetracycline: 'Tetracyclines',
  Tigecycline: 'Glycylcyclines',
  Trimethoprim: 'Folate pathway inhibitors',
  'Trimethoprim-sulfamethoxazole': 'Folate pathway inhibitors',
  'Trimethoprim-Sulfamethoxazole': 'Folate pathway inhibitors',
};

// XDR is "non-susceptible to >=1 agent in all but <=2 categories". Only
// K. pneumoniae reports it: Natacha asked for XDR to come off the S. aureus
// dashboard in the December 2026 review, so statKeysSA no longer lists it and
// nothing scores it there. The constant stays general rather than being renamed
// for Klebsiella, because the rule is the paper's, not the organism's.
export const XDR_SPARED_CATEGORIES = 2;

// Magiorakos gives S. aureus an MDR criterion the other organisms do not have.
// Table 1, verbatim: "MDR (one or more of these have to apply): (i) an MRSA is
// always considered MDR by virtue of being an MRSA, (ii) non-susceptible to >=1
// agent in >3 antimicrobial categories." Methicillin resistance alone is
// therefore MDR, whatever the category count. Keyed by the drug whose
// resistance call stands for it, so this reads the same Methicillin series the
// dashboard plots instead of re-deriving MRSA from the mec genes.
//
// On that ">3": the paper's own abstract says "three or more", and the later
// literature cites three or more, so the table's ">" is a slip. We use three or
// more — the same reading Natacha confirmed for the March review.
export const ALWAYS_MDR_DRUG = { saureus: 'Methicillin' };

export const MDR_DRUG_CLASSES = {
  // Magiorakos Table 1 (S. aureus) names the categories below. Three places
  // where AMRnet and that table do not line up exactly:
  //  - There is no separate 'Penicillins' category for S. aureus. The only
  //    beta-lactam category is the anti-staphylococcal one, tested with
  //    oxacillin/cefoxitin, whose footnote (a) says that agent "represents all
  //    other beta-lactams". Penicillin resistance is folded into it rather than
  //    counted apart, which is what the old name already did in effect.
  //  - Mupirocin is not in the table at all. It stays a category because AMRnet
  //    scores it and it is real resistance: dropping it would make a
  //    mupirocin-resistant genome count towards nothing. It is the one category
  //    here that is ours rather than the paper's.
  //  - Six of the table's categories have no AMRnet determinant (anti-MRSA
  //    cephalosporins, folate pathway inhibitors, glycylcyclines, phenicols,
  //    phosphonic acids, streptogramins), so we score 12 of its 17.
  //  - Moxifloxacin is back in drugRulesSA and statKeysSA: Natacha's December
  //    2026 list puts it in the default selection. It changes no MDR count,
  //    because Ciprofloxacin already covers the fluoroquinolone category, and
  //    it has no resistant genomes in the current data, so it plots flat.
  saureus: {
    Penicillin: 'Anti-staphylococcal beta-lactams',
    Methicillin: 'Anti-staphylococcal beta-lactams',
    Amikacin: 'Aminoglycosides',
    Gentamicin: 'Aminoglycosides',
    Kanamycin: 'Aminoglycosides',
    Tobramycin: 'Aminoglycosides',
    Erythromycin: 'Macrolides',
    Clindamycin: 'Lincosamides',
    Ciprofloxacin: 'Fluoroquinolones',
    Moxifloxacin: 'Fluoroquinolones',
    Tetracycline: 'Tetracyclines',
    Vancomycin: 'Glycopeptides',
    Linezolid: 'Oxazolidinones',
    Daptomycin: 'Lipopeptides',
    Rifampicin: 'Ansamycins',
    'Fusidic Acid': 'Fucidanes',
    Mupirocin: 'Mupirocin',
  },
  // Magiorakos does not cover S. pneumoniae — it covers S. aureus, Enterococcus,
  // Enterobacteriaceae, P. aeruginosa and Acinetobacter. Three or more classes
  // is nonetheless the definition in common use for pneumococcus (see Kim et
  // al. 2016, Clin Microbiol Rev 29:525-552, doi:10.1128/CMR.00058-15, and the
  // CDC Active Bacterial Core surveillance reports it draws on), so it is not
  // ours to claim — the March 2026 review settled that we apply three or more,
  // not that we invented it. Natacha is confirming the preferred citation with
  // Mario. Linezolid is listed but commented out of drugRulesSP and statKeysSP
  // (0 resistant genomes), so seven classes are actually scored, not eight.
  strepneumo: {
    Chloramphenicol: 'Phenicols',
    Clindamycin: 'Lincosamides',
    'Co-Trimoxazole': 'Folate pathway inhibitors',
    Erythromycin: 'Macrolides',
    Fluoroquinolones: 'Fluoroquinolones',
    Kanamycin: 'Aminoglycosides',
    Linezolid: 'Oxazolidinones',
    Tetracycline: 'Tetracyclines',
  },
  // One shared map: drugRulesKP and statKeysECOLI name the same categories, and
  // a key the organism does not score simply never comes up.
  //
  // Klebsiella, E. coli and diarrhoeagenic E. coli only. Shigella and both
  // Salmonella dashboards are absent on purpose: Magiorakos excludes those
  // genera from its Enterobacteriaceae table, so there is no category count to
  // apply, and an organism missing from this map reports no MDR at all —
  // isMDRByClassCount returns false and the three gates in filters.js skip it.
  // That is also what sends Shigella's XDR to isShigellaXDR, its own published
  // definition, instead of to the category count.
  kpneumo: ENTEROBACTERALES_CLASSES,
  ecoli: ENTEROBACTERALES_CLASSES,
  decoli: ENTEROBACTERALES_CLASSES,
};

export const statKeysSA = [
  { name: 'Amikacin', column: 'Amikacin', key: '1', resistanceView: true },
  { name: 'Gentamicin', column: 'Gentamicin', key: '1', resistanceView: true },
  { name: 'Kanamycin', column: 'Kanamycin', key: '1', resistanceView: true },
  { name: 'Tobramycin', column: 'Tobramycin', key: '1', resistanceView: true },
  { name: 'Rifampicin', column: 'Rifampicin', key: '1', resistanceView: true },
  { name: 'Methicillin', column: 'Methicillin', key: '1', resistanceView: true },
  { name: 'Penicillin', column: 'Penicillin', key: '1', resistanceView: true },
  { name: 'Ciprofloxacin', column: 'Ciprofloxacin', key: '1', resistanceView: true },
  { name: 'Moxifloxacin', column: 'Moxifloxacin', key: '1', resistanceView: true },
  { name: 'Fusidic Acid', column: 'Fusidic Acid', key: '1', resistanceView: true },
  { name: 'Vancomycin', column: 'Vancomycin', key: '1', resistanceView: true },
  { name: 'Clindamycin', column: 'Clindamycin', key: '1', resistanceView: true },
  { name: 'Daptomycin', column: 'Daptomycin', key: '1', resistanceView: true },
  { name: 'Erythromycin', column: 'Erythromycin', key: '1', resistanceView: true },
  { name: 'Mupirocin', column: 'Mupirocin', key: '1', resistanceView: true },
  { name: 'Linezolid', column: 'Linezolid', key: '1', resistanceView: true },
  { name: 'Tetracycline', column: 'Tetracycline', key: '1', resistanceView: true },
  // `key` has to carry the name, not null. The map builder passes `key` as
  // getMapStatsData's `statsKey` for every non-E. coli organism, and that
  // function scores the class count by testing `statsKey === 'MDR'`. With null
  // the test never fired, so the top-level stats reported 0 — and the drug
  // selectors drop any option whose count is 0, so MDR and XDR could not even
  // be picked in the heatmaps. Same reason statKeysKP carries its names here.
  { name: 'MDR', column: null, key: 'MDR', resistanceView: true, computed: true },
  { name: 'Pansusceptible', column: null, key: null, resistanceView: true, pansusceptible: true },
];

export const statKeysSP = [
  { name: 'Chloramphenicol', column: 'Chloramphenicol', key: '1', resistanceView: true },
  { name: 'Clindamycin', column: 'Clindamycin', key: '1', resistanceView: true },
  { name: 'Co-Trimoxazole', column: 'Co-Trimoxazole', key: '1', resistanceView: true },
  { name: 'Erythromycin', column: 'Erythromycin', key: '1', resistanceView: true },
  { name: 'Fluoroquinolones', column: 'Fluoroquinolones', key: '1', resistanceView: true },
  { name: 'Kanamycin', column: 'Kanamycin', key: '1', resistanceView: true },
  // { name: 'Linezolid', column: 'Linezolid', key: '1', resistanceView: true },
  { name: 'Tetracycline', column: 'Tetracycline', key: '1', resistanceView: true },
  { name: 'MDR', column: null, key: 'MDR', resistanceView: true, computed: true },
  { name: 'Pansusceptible', column: 'amr_gene_count', key: '0', resistanceView: true, pansusceptible: true },
];

export const statKeys = {
  styphi: statKeysST,
  ngono: statKeysNG,
  kpneumo: statKeysKP,
  // Non-typhoidal Salmonella: CipNS (≥1) and CipR (≥2) mechanisms distinct.
  sentericaints: statKeysSalmonella,
  senterica: statKeysSalmonella,
  // Shigella / E. coli: single "Ciprofloxacin" (≥1 marker in Quinolone col).
  // Shigella additionally carries its own computed 'XDR' category.
  shige: statKeysShige,
  ecoli: statKeysEcoliShige,
  decoli: statKeysEcoliShige,
  saureus: statKeysSA,
  strepneumo: statKeysSP,
  others: statKeysOthers,
};

/**
 * The stat-key list for an ECOLI-family organism.
 *
 * `statKeysECOLI` is the shared default and is what most call sites used, but
 * the lists are no longer identical: Shigella carries its own computed 'XDR'
 * category the others do not. Anywhere an organism is in scope, resolve the
 * list through here rather than reaching for statKeysECOLI, or Shigella-only
 * entries are silently dropped.
 */
export function statKeysForOrganism(organism) {
  return statKeys[organism] ?? statKeysECOLI;
}

// ---------------------------------------------------------------------------
// S. aureus — resistance stored as 1 (resistant) / 0 (susceptible)
// ---------------------------------------------------------------------------
export const drugRulesSA = [
  { key: 'Amikacin', columnID: 'Amikacin', values: ['1'] },
  { key: 'Gentamicin', columnID: 'Gentamicin', values: ['1'] },
  { key: 'Kanamycin', columnID: 'Kanamycin', values: ['1'] },
  { key: 'Tobramycin', columnID: 'Tobramycin', values: ['1'] },
  { key: 'Rifampicin', columnID: 'Rifampicin', values: ['1'] },
  { key: 'Methicillin', columnID: 'Methicillin', values: ['1'] },
  { key: 'Penicillin', columnID: 'Penicillin', values: ['1'] },
  { key: 'Ciprofloxacin', columnID: 'Ciprofloxacin', values: ['1'] },
  { key: 'Moxifloxacin', columnID: 'Moxifloxacin', values: ['1'] },
  { key: 'Fusidic Acid', columnID: 'Fusidic Acid', values: ['1'] },
  { key: 'Vancomycin', columnID: 'Vancomycin', values: ['1'] },
  { key: 'Clindamycin', columnID: 'Clindamycin', values: ['1'] },
  { key: 'Daptomycin', columnID: 'Daptomycin', values: ['1'] },
  { key: 'Erythromycin', columnID: 'Erythromycin', values: ['1'] },
  { key: 'Mupirocin', columnID: 'Mupirocin', values: ['1'] },
  { key: 'Linezolid', columnID: 'Linezolid', values: ['1'] },
  { key: 'Tetracycline', columnID: 'Tetracycline', values: ['1'] },
  { key: 'MDR', columnID: null, values: [], computed: true },
  { key: 'Pansusceptible', columnID: null, values: [], pansusceptible: true },
];

// ---------------------------------------------------------------------------
// S. pneumoniae — resistance stored as 1 (resistant) / 0 (susceptible)
// ---------------------------------------------------------------------------
export const drugRulesSP = [
  { key: 'Chloramphenicol', columnID: 'Chloramphenicol', values: ['1'] },
  { key: 'Clindamycin', columnID: 'Clindamycin', values: ['1'] },
  { key: 'Co-Trimoxazole', columnID: 'Co-Trimoxazole', values: ['1'] },
  { key: 'Erythromycin', columnID: 'Erythromycin', values: ['1'] },
  { key: 'Fluoroquinolones', columnID: 'Fluoroquinolones', values: ['1'] },
  { key: 'Kanamycin', columnID: 'Kanamycin', values: ['1'] },
  // { key: 'Linezolid', columnID: 'Linezolid', values: ['1'] },
  { key: 'Tetracycline', columnID: 'Tetracycline', values: ['1'] },
  { key: 'MDR', columnID: null, values: [], computed: true },
  { key: 'Pansusceptible', columnID: 'amr_gene_count', values: ['0'], pansusceptible: true },
];

// ---------------------------------------------------------------------------
// S. aureus — AMR marker rules
// Maps each drug to the specific acquired genes (from 'Acquired' field) and
// point mutations (from 'Variants' field, stored as 'gene_variant') that
// confer resistance to that drug.
// ---------------------------------------------------------------------------
export const markerRulesSA = {
  Amikacin: { acquired: ['aphA-3', 'aadD'], variants: [] },

  Ciprofloxacin: {
    acquired: [],
    variants: [
      'grlA_S80F',
      'grlA_S80Y',
      'grlA_E84K',
      'grlA_A116V',
      'grlA_A116E',
      'grlB_D432V',
      'grlB_D432N',
      'grlB_D432H',
      'grlB_D443E',
      'grlB_R444S',
      'grlB_P451S',
      'grlB_R470D',
      'grlB_P585S',
      'gyrA_D73G',
      'gyrA_G82C',
      'gyrA_S84L',
      'gyrA_S84V',
      'gyrA_S84A',
      'gyrA_S85P',
      'gyrA_E88K',
      'gyrA_E88L',
      'gyrA_E88R',
      'gyrA_G106D',
      'gyrB_D437N',
      'gyrB_E477D',
    ],
  },

  Clindamycin: { acquired: ['ermA', 'ermA_SDS'], variants: [] },

  Daptomycin: {
    acquired: [],
    variants: ['rpoB_A621E', 'mprF_S295L', 'mprF_T345A'],
  },

  Erythromycin: {
    acquired: ['ermA', 'ermB', 'ermC', 'erm33', 'ermT', 'mefA', 'mefE', 'msrA', 'ereA', 'ereB'],
    variants: [],
  },

  'Fusidic Acid': {
    acquired: ['fusB', 'fusC', 'fusD'],
    variants: [
      'fusA_F88L',
      'fusA_V90A',
      'fusA_V90I',
      'fusA_P114H',
      'fusA_Q115L',
      'fusA_T385N',
      'fusA_P404L',
      'fusA_P404Q',
      'fusA_P406L',
      'fusA_D434N',
      'fusA_T436I',
      'fusA_H438N',
      'fusA_E444K',
      'fusA_G451V',
      'fusA_E444V',
      'fusA_G452S',
      'fusA_G452C',
      'fusA_N453I',
      'fusA_L456F',
      'fusA_H457Q',
      'fusA_H457Y',
      'fusA_L461K',
      'fusA_L461S',
      'fusA_L461F',
      'fusA_D436G',
      'fusA_R464C',
      'fusA_R464S',
      'fusA_R464H',
      'fusA_P478S',
      'fusA_G556S',
      'fusA_G617D',
      'fusA_F652S',
      'fusA_Y654N',
      'fusA_A655E',
      'fusA_A655P',
      'fusA_T656K',
      'fusA_R659C',
      'fusA_R659L',
      'fusA_R659S',
      'fusA_G664S',
    ],
  },

  Gentamicin: { acquired: ['aacA-aphD'], variants: [] },

  Kanamycin: { acquired: ['aphA-3', 'aadD', 'aacA-aphD'], variants: [] },

  Linezolid: {
    acquired: ['cfr'],
    variants: ['rplD_K68Q', 'rplC_G139R', 'rplC_G152D', 'rplC_G155R', 'rplC_M169L'],
  },

  Methicillin: { acquired: ['mecA', 'mecC'], variants: [] },

  Moxifloxacin: { acquired: [], variants: [] },

  Mupirocin: {
    acquired: ['ileS-2', 'mupB'],
    variants: ['ileS-1_H67Q', 'ileS-1_F563L', 'ileS-1_V588F', 'ileS-1_G593V', 'ileS-1_V631F', 'ileS-1_R816C'],
  },

  Penicillin: { acquired: ['blaZ', 'blaZ_LGA251', 'mecA'], variants: [] },

  Rifampicin: {
    acquired: [],
    variants: [
      'rpoB_S464P',
      'rpoB_S463P',
      'rpoB_I527F',
      'rpoB_N474K',
      'rpoB_Q468R',
      'rpoB_Q468K',
      'rpoB_Q468L',
      'rpoB_S486L',
      'rpoB_D471Y',
      'rpoB_D552N',
      'rpoB_D550G',
      'rpoB_R484H',
      'rpoB_A477T',
      'rpoB_A477V',
      'rpoB_A477D',
      'rpoB_A477G',
      'rpoB_H481Y',
      'rpoB_H481N',
      'rpoB_H481D',
    ],
  },

  Tetracycline: { acquired: ['tetK', 'tetM', 'tetL', 'tetO'], variants: [] },

  Tobramycin: { acquired: ['aphA-3', 'aadD', 'aacA-aphD'], variants: [] },

  Vancomycin: { acquired: ['vanA', 'vanZ'], variants: [] },
};

// ---------------------------------------------------------------------------
// S. pneumoniae — AMR marker rules
// Maps each drug to the specific acquired genes (from 'Acquired' field) and
// point mutations (from 'Variants' field, stored as 'gene_variant') that
// confer resistance to that drug.
// ---------------------------------------------------------------------------
const _ermSP = [
  'erm30',
  'erm31',
  'erm32',
  'erm33',
  'erm34',
  'erm36',
  'erm38',
  'erm39',
  'erm40',
  'erm42',
  'ermA',
  'ermB',
  'ermC_13',
  'ermB_UPST',
  'ermD',
  'ermE',
  'ermF',
  'ermG',
  'ermN',
  'ermO',
  'ermQ',
  'ermS',
  'ermT',
  'ermW',
  'ermX',
  'ermY',
  'ermZ',
];
export const markerRulesSP = {
  Chloramphenicol: {
    acquired: [
      'cat_1',
      'cat_2',
      'cat_3',
      'cat_4',
      'cat_5',
      'cat86',
      'catA1',
      'catA2',
      'catA3',
      'catB',
      'catB1',
      'catB2',
      'catB3',
      'catB7',
      'catB9',
      'catB10',
      'catP',
      'catQ',
      'cat_pC194',
      'cat_pC221',
      'cat_pC233',
    ],
    variants: [],
  },
  Clindamycin: {
    acquired: ['lnuA', 'lnuB', 'lnuC', 'lnuD', 'lnuF', 'lsaA', 'lsaB', 'lsaC', ..._ermSP],
    variants: ['23S_rRNA_a2062g'],
  },
  'Co-Trimoxazole': { acquired: [], variants: ['folP_aa_insert_57-70', 'folA_I100L'] },
  Erythromycin: {
    acquired: ['mefA_3', 'mefA_10', 'mefB', ..._ermSP],
    variants: ['23S_rRNA_a2062g'],
  },
  Fluoroquinolones: {
    acquired: [],
    variants: [
      'gyrA_S81F',
      'gyrA_S81Y',
      'gyrA_S81C',
      'gyrA_S81I',
      'gyrA_E85K',
      'gyrA_Q118K',
      'gyrB_E474K',
      'parC_A63T',
      'parC_S79F',
      'parC_S79Y',
      'parC_S79L',
      'parC_D83G',
      'parC_D83N',
      'parE_E474K',
      'parE_D435N',
      'parE_D435H',
      'parE_P454S',
    ],
  },
  // Both spellings: the rule was written 'aph_3prime_III_1' and the data says
  // "aph_3'_III_1", so Kanamycin matched none of the 498 S. pneumoniae genomes
  // that carry the gene. Keeping the old spelling too, in case a future
  // download writes it that way.
  Kanamycin: { acquired: ["aph_3'_III_1", 'aph_3prime_III_1'], variants: [] },
  Linezolid: { acquired: [], variants: [] },
  Tetracycline: {
    acquired: [
      'tet32',
      'tetK',
      'tetM_1',
      'tetM_2',
      'tetM_4',
      'tetM_5',
      'tetM_8',
      'tetM_10',
      'tetM_11',
      'tetM_12',
      'tetM_13',
      'tetS_M',
    ],
    variants: [],
  },
};
