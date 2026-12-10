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

Combined resistance definitions (MDR, XDR, PDR)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

   The variables above are per drug or drug class. The dashboards also report
   combined verdicts over several of them. Where a published definition exists
   for the organism, we use it; where one does not, the table says whose rule it
   is instead.

   For *E. coli*, *Shigella*, non-typhoidal *Salmonella* and *Klebsiella
   pneumoniae*, the definitions are those of `Magiorakos et al. 2012
   <https://doi.org/10.1016/j.cmi.2011.09.002>`_, the joint ECDC/CDC expert
   consensus:

   - **MDR**: non-susceptible to at least one agent in **three or more**
     antimicrobial categories.
   - **XDR**: non-susceptible to at least one agent in **all but two or fewer**
     categories.
   - **PDR**: non-susceptible to **all** agents in **all** categories.

   That consensus is still the standard. A systematic review of 2,465 papers
   published up to August 2025 (`Tan et al. 2026
   <https://doi.org/10.1093/jacamr/dlag205>`_) found Magiorakos remained the
   most used definition by a wide margin, with no successor consensus — only a
   call for one.

   The unit of counting is the **antimicrobial category**, not the individual
   drug. This matters: for *K. pneumoniae*, Trimethoprim, Sulfonamides and
   Trimethoprim-sulfamethoxazole are three of the twelve resistance variables
   but one category between them (folate pathway inhibitors), so counting
   variables rather than categories would put a genome with a single *sul* or
   *dfr* marker three-quarters of the way to MDR.

.. list-table::
   :widths: 32 44 44 30
   :header-rows: 1

   * - Dashboard
     - MDR
     - XDR
     - Definition from
   * - *E. coli*
     - ≥3 of 11 categories
     - not reported
     - Magiorakos
   * - *E. coli* (diarrheagenic)
     - ≥3 of 11 categories
     - not reported
     - Magiorakos
   * - *Shigella* + EIEC
     - ≥3 of 11 categories
     - non-susceptible to an extended-spectrum cephalosporin **and** a
       fluoroquinolone **and** a macrolide
     - Magiorakos (MDR); published clinical definition (XDR)
   * - *Klebsiella pneumoniae*
     - ≥3 of 10 categories
     - ≥8 of 10 categories
     - Magiorakos
   * - *Salmonella* (non-typhoidal)
     - ≥3 of 11 categories
     - not reported
     - Magiorakos
   * - *Salmonella* (invasive non-typhoidal)
     - ≥3 of 11 categories
     - not reported
     - Magiorakos
   * - *Salmonella* Typhi
     - resistant to ampicillin, chloramphenicol and
       trimethoprim-sulfamethoxazole
     - MDR plus resistant to ciprofloxacin and ceftriaxone
     - Typhoid-specific published definitions
   * - *Neisseria gonorrhoeae*
     - resistant to one category I drug plus two or more category II drugs
     - resistant to two or more category I drugs plus three or more category II
       drugs
     - Gonococcal AMR surveillance definitions

.. only:: dev

   .. list-table::
      :widths: 32 44 44 30
      :header-rows: 1

      * - Dashboard (development only)
        - MDR
        - XDR
        - Definition from
      * - *Staphylococcus aureus*
        - ≥3 of 12 categories, **or any MRSA**
        - ≥10 of 12 categories
        - Magiorakos
      * - *Streptococcus pneumoniae*
        - ≥3 of 7 drug classes
        - not reported
        - AMRnet team, March 2026 review

   .. container:: justify-text

      *S. aureus* carries an extra MDR criterion from the source table, quoted
      verbatim: "an MRSA is always considered MDR by virtue of being an MRSA".
      Methicillin resistance alone therefore makes a genome MDR, whatever its
      category count. On the current development data this accounts for about a
      sixth of all MDR calls.

      Magiorakos covers *S. aureus*, *Enterococcus*, *Enterobacteriaceae*,
      *Pseudomonas aeruginosa* and *Acinetobacter* — it does **not** cover
      *S. pneumoniae*. The pneumococcal MDR rule above is the AMRnet team's own,
      agreed in the March 2026 review.

.. container:: justify-text

   **Three caveats worth stating plainly.**

   Magiorakos is a phenotypic definition, applied to antimicrobial
   susceptibility testing. AMRnet infers resistance from genome determinants,
   which Tan et al. list as one of the recognised deviations from the standard.
   These calls are genotype-inferred and are not equivalent to AST results.

   The definition also assumes an isolate was tested against all, or nearly all,
   of the categories. AMRnet scores only the categories it has determinants for
   — 10 of the 17 Enterobacteriaceae categories for *K. pneumoniae*, for
   instance — so XDR here means "all but two of the categories we can score",
   not all but two of the paper's. The literature calls this
   **possible XDR**, and it should be read that way.

   **PDR is not reported on any dashboard.** It requires non-susceptibility to
   every agent in every category, which on genome data would be a permanently
   empty series rather than a finding.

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
