*Staphylococcus aureus*
=======================

.. container:: justify-text

   *Staphylococcus aureus* is a major human pathogen responsible for a wide range of infections, from uncomplicated skin and soft-tissue infections to bacteraemia, endocarditis, osteomyelitis, and healthcare-associated pneumonia. Resistance to methicillin (MRSA) and emerging resistance to last-resort agents such as vancomycin, daptomycin, and linezolid are a sustained global concern and are tracked by the WHO Bacterial Priority Pathogens List.

   The AMRnet *S. aureus* view integrates public genomic surveillance to summarise geographic and temporal trends in antimicrobial resistance, lineage distribution, and the presence of key resistance determinants.

   .. note::

      The *S. aureus* module is in preparation. This page will be expanded with variable definitions, lineage schemes, and the full list of source studies once the first data release is available.

Variable definitions
~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

   - **Genotypes (MLST)**: 7-locus sequence types from the *S. aureus* MLST scheme hosted by `PubMLST <https://pubmlst.org/saureus/>`_.
   - **Clonal complexes (CC)**: groupings of closely related STs (e.g., CC5, CC8, CC22, CC30, CC398) that define the major globally circulating lineages.
   - **spa type**: polymorphism of the protein A gene, commonly used alongside MLST for finer-grained typing.
   - **SCCmec type**: the staphylococcal cassette chromosome carrying *mecA* / *mecC*; determines MRSA status and is typed by cassette architecture.
   - **AMR determinants**: acquired and mutation-based determinants of resistance to β-lactams (*mecA*, *mecC*, *blaZ*), macrolides / lincosamides / streptogramins B (*erm*, *msr*, *mph*), aminoglycosides (*aac(6')-aph(2'')*, *aph(3')*, *ant(4')*), tetracyclines (*tet(K)*, *tet(M)*, *tet(L)*), fluoroquinolones (*gyrA*, *grlA* mutations), trimethoprim (*dfrA*, *dfrG*, *dfrK*), fusidic acid (*fusA* mutations, *fusB*, *fusC*), mupirocin (*mupA*/*mupB*), linezolid (*cfr*, 23S rRNA mutations), vancomycin (*vanA* — rare), and daptomycin (*mprF* mutations).
   - **Virulence**: Panton-Valentine leukocidin (*lukS-PV/lukF-PV*), toxic shock syndrome toxin (*tst*), exfoliative toxins (*eta*, *etb*, *etd*), and enterotoxin genes.

Abbreviations
~~~~~~~~~~~~~

.. container:: justify-text

   - **MRSA**: methicillin-resistant *S. aureus* (carriage of *mecA* or *mecC*).
   - **MSSA**: methicillin-susceptible *S. aureus*.
   - **MDR**: multidrug resistant — non-susceptible to at least one agent in three or more of the twelve antimicrobial categories scored here, **or any MRSA**. `Magiorakos et al. 2012 <https://doi.org/10.1016/j.cmi.2011.09.002>`_ states that "an MRSA is always considered MDR by virtue of being an MRSA", so methicillin resistance alone is sufficient whatever the category count.
   - **XDR**: extensively drug resistant — non-susceptible to at least one agent in all but two of those twelve categories. AMRnet scores twelve of the paper's seventeen categories, so this is *possible* XDR; see :ref:`Combined resistance definitions <combined-resistance-definitions>`.
   - **VRSA**: vancomycin-resistant *S. aureus* (MIC ≥ 16 mg/L, typically *vanA*-mediated).
   - **VISA / hVISA**: vancomycin-intermediate / heterogeneous-intermediate *S. aureus*.
   - **CA-MRSA / HA-MRSA**: community- vs healthcare-associated MRSA.
   - **LA-MRSA**: livestock-associated MRSA (predominantly CC398).

Inducible clindamycin resistance
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

   Pathogenwatch reports three calls for clindamycin in *S. aureus*:
   ``Resistant``, ``Inducible`` and ``None``. **AMRnet counts** ``Inducible``
   **as resistant.**

   ``Inducible`` is the *erm*-mediated MLSb phenotype — an isolate that tests
   susceptible to clindamycin on a plain disc but expresses resistance once
   induced, which is what the D-test detects. CLSI (M100) and the IDSA
   guidelines both say to report these isolates as clindamycin resistant,
   because clindamycin therapy selects for the constitutive phenotype and the
   treatment fails. Counting them as susceptible would understate clindamycin
   resistance in a way that matters clinically, so AMRnet reports them as
   resistant.

   This is a curation decision taken in December 2026, and it departs from the
   earlier AMRnet pipeline, which counted ``Inducible`` as susceptible. *S.
   aureus* clindamycin prevalence is therefore higher than in releases before
   this change. The mapping is applied once, in the ingestion engine — see
   :doc:`ingestion-engine` — so every plot and the data download agree.

Data source
~~~~~~~~~~~

.. container:: justify-text

   Source studies and BioProject accessions will be listed here once the *S. aureus* data release is published.
