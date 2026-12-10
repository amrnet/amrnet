*Streptococcus pneumoniae*
==========================

.. container:: justify-text

   *Streptococcus pneumoniae* (pneumococcus) is a leading cause of community-acquired pneumonia, meningitis, otitis media, and invasive pneumococcal disease (IPD), with the highest burden in young children and older adults. Pneumococcal conjugate vaccines (PCV7, PCV10, PCV13, PCV15, PCV20) have reshaped the global serotype landscape, driving declines in vaccine-type disease while enabling replacement by non-vaccine serotypes. Resistance to penicillin, macrolides, tetracyclines, and trimethoprim–sulfamethoxazole remains common, and multidrug-resistant lineages are monitored closely.

   The AMRnet *S. pneumoniae* view summarises genomic surveillance of serotype distribution, Global Pneumococcal Sequence Cluster (GPSC) lineages, and AMR determinants across geography and time.

   .. note::

      The *S. pneumoniae* module is in preparation. This page will be expanded with variable definitions, vaccine-coverage annotations, and the full list of source studies once the first data release is available.

Variable definitions
~~~~~~~~~~~~~~~~~~~~

.. container:: justify-text

   - **Serotype**: capsular polysaccharide type predicted *in silico* (e.g., by `seroBA <https://github.com/sanger-pathogens/seroBA>`_ or `PneumoCaT <https://github.com/phe-bioinformatics/PneumoCaT>`_), following the standard nomenclature of >100 known serotypes.
   - **Genotypes (MLST)**: 7-locus sequence types from the *S. pneumoniae* MLST scheme hosted by `PubMLST <https://pubmlst.org/spneumoniae/>`_.
   - **GPSC (Global Pneumococcal Sequence Cluster)**: whole-genome-based lineage definitions from the `Global Pneumococcal Sequencing Project <https://www.pneumogen.net/gps/>`_, providing a stable global framework for lineage tracking.
   - **Vaccine coverage**: annotation of whether a serotype is included in PCV7, PCV10, PCV13, PCV15, or PCV20 formulations.
   - **AMR determinants**: penicillin-binding protein (*pbp1a*, *pbp2b*, *pbp2x*) mosaic alleles and substitutions underlying β-lactam resistance; macrolide resistance (*ermB*, *mefA/E*); tetracycline resistance (*tetM*, *tetO*); fluoroquinolone resistance (*gyrA*, *parC* mutations); trimethoprim (*folA* I100L) and sulfamethoxazole (*folP* insertions) resistance; chloramphenicol (*cat*) resistance.

Abbreviations
~~~~~~~~~~~~~

.. container:: justify-text

   - **IPD**: invasive pneumococcal disease.
   - **PCV7 / PCV10 / PCV13 / PCV15 / PCV20**: pneumococcal conjugate vaccines and their serotype compositions.
   - **PNSP**: penicillin non-susceptible pneumococcus (MIC ≥ 0.12 mg/L by CLSI meningitis breakpoints).
   - **MDR**: resistant to three or more of the seven antimicrobial classes scored here. This is the AMRnet team's own rule, agreed in the March 2026 review: the Magiorakos consensus used for the other dashboards covers *S. aureus*, *Enterococcus*, *Enterobacteriaceae*, *Pseudomonas aeruginosa* and *Acinetobacter*, but not *S. pneumoniae*. See :ref:`Combined resistance definitions <combined-resistance-definitions>`.
   - **GPSC**: Global Pneumococcal Sequence Cluster.

Resistance calls
~~~~~~~~~~~~~~~~

.. container:: justify-text

   Pathogenwatch calls *S. pneumoniae* for ten agents — chloramphenicol,
   clindamycin, erythromycin, fluoroquinolones, kanamycin, linezolid,
   tetracycline, trimethoprim, sulfamethoxazole and co-trimoxazole — and
   reports each as ``Resistant``, ``Intermediate`` or ``None``. **AMRnet counts**
   ``Intermediate`` **as not resistant**, which is what it has always published.

   ``Intermediate`` is a curated effect in the Pathogenwatch library, assigned
   where the evidence places carriers between susceptible and resistant rather
   than at either end. It is not rare: in a December 2026 download, 1,310 of
   8,000 genomes carried at least one, most of them co-trimoxazole. Some of
   those assignments are explicitly provisional — ``tetM_4`` is marked
   intermediate on curator judgement, from a validation cohort of 16
   intermediate, 7 resistant and 13 susceptible phenotypes among 36 carriers,
   with a note to revisit it.

   Counting ``Intermediate`` as resistant was considered in December 2026, at
   the same time as the decision to count *S. aureus* ``Inducible`` as
   resistant, and rejected: unlike inducible clindamycin resistance, no
   standard directs that an intermediate call be reported as resistant, and
   several of the assignments behind it are provisional. It would move
   co-trimoxazole from 24.4% to 38.2%. Should that be revisited, the change
   belongs in the ingestion engine, where the mapping is applied once; see
   :doc:`ingestion-engine`.

   The β-lactams are different. ``Penicillin``, ``Amoxicillin``,
   ``Cefotaxime``, ``Ceftriaxone``, ``Cefuroxime`` and ``Meropenem`` come from
   the PBP analysis as predicted MICs rather than as a resistant-or-not call,
   and the dashboard does not yet interpret them.

Data source
~~~~~~~~~~~

.. container:: justify-text

   Source studies and BioProject accessions will be listed here once the *S. pneumoniae* data release is published. The Global Pneumococcal Sequencing Project (`GPS <https://www.pneumogen.net/gps/>`_) is expected to be the primary upstream source.
