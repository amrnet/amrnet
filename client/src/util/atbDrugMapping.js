// Maps ATB consumption classes (from WHO GLASS / ESAC-Net) to AMRnet drug names
// IMPORTANT: Drug names must match the keys in drugsCountriesData for each organism.
//
// drugsCountriesData keys come from:
//   styphi:       Object.keys(drugClassesRulesST) = Ampicillin/Amoxicillin, Azithromycin, Ceftriaxone, Ciprofloxacin, Chloramphenicol, Sulfonamides, Tetracycline, Trimethoprim
//   kpneumo:      markersDrugsKP = Aminoglycosides, Carbapenems, Ciprofloxacin R, Colistin, ESBL, Fosfomycin, Chloramphenicol, Sulfonamides, Tetracycline, Tigecycline, Trimethoprim, ...
//   ngono:        Object.keys(drugClassesRulesNG) = Azithromycin, Ceftriaxone, Ciprofloxacin, Sulfonamides, Tetracycline, Cefixime, Benzylpenicillin, Spectinomycin
//   ecoli/decoli/shige (statKeysEcoliShige):   Aminoglycosides, Ampicillin, Carbapenems, Chloramphenicol, Ciprofloxacin, Colistin, ESBL, Fosfomycin, Macrolide, Pansusceptible, Tetracycline, Trimethoprim, Trimethoprim-Sulfamethoxazole
//   senterica/sentericaints (statKeysSalmonella): same as above PLUS 'Ciprofloxacin NS' and 'Ciprofloxacin R' (computed, disjoint categories)
//   saureus:      statKeysSA.map(d => d.name) = Amikacin, Gentamicin, Tobramycin, Kanamycin, Methicillin, Penicillin, Fusidic Acid, Vancomycin, Clindamycin, Erythromycin, Mupirocin, Linezolid, Tetracycline, Trimethoprim, Daptomycin, Rifampicin, Ciprofloxacin, Moxifloxacin, Teicoplanin
//   strepneumo:   statKeysSP.map(d => d.name) = Chloramphenicol, Clindamycin, Erythromycin, Fluoroquinolone, Kanamycin, Linezolid, Tetracycline, Trimethoprim, Sulfamethoxazole, Co-Trimoxazole

export const atbToAmrnetMapping = {
  styphi: {
    // 'Ciprofloxacin' is not a Typhi key — the rule set exposes
    // 'Ciprofloxacin NS' (CipNS + CipR, the TyphiNET headline metric, which is
    // also what WHO means by non-susceptible) and 'Ciprofloxacin R'. The bare
    // name silently matched nothing and this class read 0% everywhere.
    'Fluoroquinolones': ['Ciprofloxacin NS'],
    'Cephalosporins': ['Ceftriaxone'],
    'Macrolides': ['Azithromycin'],
    'Penicillins': ['Ampicillin/Amoxicillin'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim'],
  },
  kpneumo: {
    'Fluoroquinolones': ['Ciprofloxacin R'],
    'Cephalosporins': ['ESBL'],
    'Carbapenems': ['Carbapenems'],
    'Aminoglycosides': ['Aminoglycosides'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim'],
  },
  ngono: {
    'Fluoroquinolones': ['Ciprofloxacin'],
    'Cephalosporins': ['Ceftriaxone', 'Cefixime'],
    'Macrolides': ['Azithromycin'],
    'Penicillins': ['Benzylpenicillin'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Sulfonamides'],
  },
  ecoli: {
    'Fluoroquinolones': ['Ciprofloxacin NS'],
    'Cephalosporins': ['ESBL'],
    'Carbapenems': ['Carbapenems'],
    'Aminoglycosides': ['Aminoglycosides'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim-Sulfamethoxazole'],
    'Penicillins': ['Ampicillin'],
    'Macrolides': ['Macrolide'],
  },
  decoli: {
    'Fluoroquinolones': ['Ciprofloxacin NS'],
    'Cephalosporins': ['ESBL'],
    'Carbapenems': ['Carbapenems'],
    'Aminoglycosides': ['Aminoglycosides'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim-Sulfamethoxazole'],
    'Penicillins': ['Ampicillin'],
    'Macrolides': ['Macrolide'],
  },
  shige: {
    'Fluoroquinolones': ['Ciprofloxacin NS'],
    'Cephalosporins': ['ESBL'],
    'Carbapenems': ['Carbapenems'],
    'Macrolides': ['Macrolide'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim-Sulfamethoxazole'],
    'Penicillins': ['Ampicillin'],
  },
  senterica: {
    'Fluoroquinolones': ['Ciprofloxacin NS'],
    'Cephalosporins': ['ESBL'],
    'Carbapenems': ['Carbapenems'],
    'Aminoglycosides': ['Aminoglycosides'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim'],
    'Penicillins': ['Ampicillin'],
    'Macrolides': ['Macrolide'],
  },
  sentericaints: {
    'Fluoroquinolones': ['Ciprofloxacin NS'],
    'Cephalosporins': ['ESBL'],
    'Carbapenems': ['Carbapenems'],
    'Aminoglycosides': ['Aminoglycosides'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Trimethoprim'],
    'Penicillins': ['Ampicillin'],
    'Macrolides': ['Macrolide'],
  },
  saureus: {
    'Penicillins': ['Methicillin', 'Penicillin'],
    'Fluoroquinolones': ['Ciprofloxacin', 'Moxifloxacin'],
    'Macrolides': ['Erythromycin'],
    'Tetracyclines': ['Tetracycline'],
    'Aminoglycosides': ['Gentamicin'],
    // 'Trimethoprim' is a statKeysSA name but not a drugRulesSA key, so the
    // per-genome engine cannot score it and this class is reported as
    // unavailable in the plot rather than drawn as 0%.
    'Sulfonamides+Trimethoprim': ['Trimethoprim'],
  },
  strepneumo: {
    'Fluoroquinolones': ['Fluoroquinolones'],
    'Macrolides': ['Erythromycin'],
    'Tetracyclines': ['Tetracycline'],
    'Sulfonamides+Trimethoprim': ['Co-Trimoxazole'],
  },
};

export function getATBClassesForOrganism(organism) {
  return Object.keys(atbToAmrnetMapping[organism] || {});
}

export function getAmrnetDrugsForATBClass(organism, atbClass) {
  return atbToAmrnetMapping[organism]?.[atbClass] || [];
}
