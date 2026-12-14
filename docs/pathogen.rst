.. _individual_pathogen_details:

Individual pathogen details
===========================

.. container:: justify-text

    Each dashboard is populated a bit differently, from different sources and with different inclusion criteria, using AMR genotyping and lineage definitions specific to the pathogen.

    Select a pathogen below to see the details:

    - *Escherichia coli*
    - *Escherichia coli* (diarrheagenic)
    - *Shigella* + EIEC
    - *Klebsiella pneumoniae*
    - *Neisseria gonorrhoeae*
    - *Salmonella* (non-typhoidal)
    - *Salmonella* (invasive non-typhoidal)
    - *Salmonella* Typhi
    
    .. only:: dev

       - *Staphylococcus aureus*
       - *Streptococcus pneumoniae*

    A list of all upstream databases and tools, with links and citations, is available on the :ref:`Source data & tools <source>` page.

.. _amr-definition-table:

AMR definitions based on Enterobase/AMRfinderplus data
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

These definitions are used in the *E. coli*, *Shigella*, and non-typhoidal *Salmonella* dashboards, where data are populated from `Enterobase <https://enterobase.warwick.ac.uk/>`_ which uses `AMRfinderplus <https://www.ncbi.nlm.nih.gov/pathogens/antimicrobial-resistance/AMRFinder/>`_ to identify AMR determinants from genome assemblies. For other organisms, populated from Pathogenwatch, see the pathogen-specific pages above for details of how AMR is detected/defined.


.. list-table::
   :widths: 50 40 60 70
   :header-rows: 1

   * - Resistance indicator variable
     - Definition
     - Enterobase column/s
     - AMRFinderPlus Class/Subclass
   * - Ampicillin
     - ≥1 marker from any column
     - Penicillin, Carbapenemase, ESBL
     - Subclass: BETA-LACTAM
   * - Aminoglycosides
     - ≥1 marker
     - Aminoglycoside
     - Class: AMINOGLYCOSIDE
   * - Carbapenems
     - ≥1 marker
     - Carbapenemase
     - Subclass: CARBAPENEM
   * - Ciprofloxacin (non-susceptible)
     - ≥1 marker
     - Quinolone
     - Class: QUINOLONE
   * - Chloramphenicol
     - ≥1 marker
     - Phenicol
     - Class: PHENICOL
   * - Colistin
     - ≥1 marker
     - Colistin
     - Class: COLISTIN
   * - ESBL
     - ≥1 marker from any column
     - ESBL, Carbapenemase
     - Subclass: CEPHALOSPORIN
   * - Fosfomycin
     - ≥1 marker
     - Fosfomycin
     - Class: FOSFOMYCIN
   * - Macrolide
     - mph(A) or acrB_R717
     - Macrolide
     - Class: MACROLIDE
   * - Tetracycline
     - ≥1 marker
     - Tetracycline
     - Class: TETRACYCLINE
   * - Tigecycline
     - ≥1 marker
     - Other Classes: Tigecycline
     - Subclass: TIGECYCLINE
   * - Trimethoprim
     - ≥1 marker
     - Trimethoprim
     - Class: TRIMETHOPRIM
   * - Trimethoprim-Sulfamethoxazole
     - ≥1 marker from each column
     - Trimethoprim, Sulfonamide
     - Class: TRIMETHOPRIM, SULFONAMIDE
   * - Pansusceptible
     - 0 markers
     - all AMR columns
     - —

.. _combined-resistance-definitions:

Combined resistance definitions (MDR and XDR)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

   The variables above are per drug or drug class. Some dashboards also report
   a combined verdict over several of them. Each one is listed below with the
   dashboard variables it is calculated from. Where a dashboard is not listed,
   it reports no combined verdict; users wanting a particular combination of
   drugs can select that combination directly in the dashboard. PDR is not
   reported on any dashboard.

   For *E. coli*, diarrhoeagenic *E. coli* and *Klebsiella pneumoniae* the
   source is `Magiorakos et al. 2012
   <https://doi.org/10.1111/j.1469-0691.2011.03570.x>`_, the joint ECDC/CDC
   expert consensus, which excludes "Streptococcus pneumoniae, Salmonella spp.,
   Shigella spp. and Neisseria gonorrhoeae"; its Enterobacteriaceae category
   count is therefore not applied to the *Shigella* or *Salmonella* dashboards.
   Two of its rules govern the counts below: the unit of counting is the
   antimicrobial **category**, not the dashboard variable, and a category a
   species is intrinsically resistant to is removed before the criteria are
   applied.

In the table, ``&`` means "and", and variables separated by ``/`` are one
category, satisfied by any one of them.

.. list-table::
   :widths: 24 10 56 30
   :header-rows: 1

   * - Dashboard
     - Verdict
     - How it is applied, in AMRnet variables
     - Source
   * - *E. coli*, *E. coli* (diarrheagenic)
     - MDR
     - Non-susceptible in **3 or more** of these 11 categories: Aminoglycosides
       · Ampicillin · Carbapenems · Chloramphenicol · Ciprofloxacin NS /
       Ciprofloxacin R · Colistin · ESBL · Fosfomycin · Macrolide ·
       Tetracycline · Trimethoprim / Trimethoprim-Sulfamethoxazole
     - Magiorakos
   * - *Klebsiella pneumoniae*
     - MDR
     - Non-susceptible in **3 or more** of these 10 categories: Aminoglycosides
       · Carbapenems · Chloramphenicol · Ciprofloxacin R · Colistin · ESBL ·
       Fosfomycin · Tetracycline · Tigecycline · Trimethoprim / Sulfonamides /
       Trimethoprim-sulfamethoxazole. Ampicillin is excluded: *K. pneumoniae*
       is intrinsically resistant to the penicillins.
     - Magiorakos
   * - *Klebsiella pneumoniae*
     - XDR
     - Non-susceptible in **8 or more** of those same 10 categories, i.e. all
       but two of them. The 10 are the categories AMRnet has determinants for,
       out of the 17 in the paper, so this is *possible* XDR.
     - Magiorakos
   * - *Shigella* + EIEC
     - XDR
     - ESBL **&** Ciprofloxacin R **&** Macrolide — all three required
     - Published clinical definition, adopted for *Shigella* at the 7 December
       2026 meeting
   * - *Salmonella* Typhi
     - MDR
     - Read from the upstream ``MDR`` column, which Pathogenwatch computes as
       Ampicillin/Amoxicillin **&** Chloramphenicol **&** Trimethoprim **&**
       Sulfonamides
     - Typhoid-specific published definition
   * - *Salmonella* Typhi
     - XDR
     - Read from the upstream ``XDR`` column: MDR **&** Ciprofloxacin **&**
       Ceftriaxone
     - Typhoid-specific published definition
   * - *Neisseria gonorrhoeae*
     - MDR
     - **1 or more** of Azithromycin / Ceftriaxone / Cefixime (category I)
       **&** **2 or more** of Ciprofloxacin / Spectinomycin / Benzylpenicillin
       (category II)
     - Gonococcal AMR surveillance definitions
   * - *Neisseria gonorrhoeae*
     - XDR
     - **2 or more** of Azithromycin / Ceftriaxone / Cefixime (category I)
       **&** **3 or more** of Ciprofloxacin / Spectinomycin / Benzylpenicillin
       (category II)
     - Gonococcal AMR surveillance definitions

.. only:: dev

   .. list-table::
      :widths: 24 10 56 30
      :header-rows: 1

      * - Dashboard (development only)
        - Verdict
        - How it is applied, in AMRnet variables
        - Source
      * - *Staphylococcus aureus*
        - MDR
        - Methicillin (any MRSA is MDR by that fact alone), **or**
          non-susceptible in **3 or more** of these 12 categories: Amikacin /
          Gentamicin / Kanamycin / Tobramycin · Ciprofloxacin / Moxifloxacin ·
          Clindamycin · Daptomycin · Erythromycin · Fusidic Acid · Linezolid ·
          Methicillin / Penicillin · Mupirocin · Rifampicin · Tetracycline ·
          Vancomycin
        - Magiorakos, which states that "an MRSA is always considered MDR by
          virtue of being an MRSA"
      * - *Streptococcus pneumoniae*
        - MDR
        - Non-susceptible in **3 or more** of these 7 classes: Chloramphenicol
          · Clindamycin · Co-Trimoxazole · Erythromycin · Fluoroquinolones ·
          Kanamycin · Tetracycline
        - The three-or-more-classes definition in common use for pneumococcus;
          see `Kim et al. 2016 <https://doi.org/10.1128/CMR.00058-15>`_.
          Magiorakos excludes *S. pneumoniae*.

.. raw:: html

    <p><a href="javascript:history.back()">← Go back</a></p>


.. toctree::
    :maxdepth: 2
    :hidden:

    Escherichia coli  <ecoli>
    Escherichia coli diarrheagenic <decoli>
    Shigella + EIEC <shige>
    Klebsiella pneumoniae <kpneumo>
    Neisseria gonorrhoeae <ngono>
    Salmonella (non-typhoidal) <senterica>
    Salmonella (invasive non-typhoidal) <sentericaints>
    Salmonella Typhi <styphi>

.. only:: dev

   .. toctree::
       :maxdepth: 2
       :hidden:

       Staphylococcus aureus <saureus>
       Streptococcus pneumoniae <strepneumo>
