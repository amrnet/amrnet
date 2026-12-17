.. _database:

Database
========

.. container:: justify-text

   AMRnet is built on a curated, genome-derived database of public bacterial genomes. For each organism, sample-level
   metadata (country, year, source, lineage/genotype) is combined with AMR determinants and predicted resistance
   phenotypes, harmonised from the upstream platforms listed in :ref:`Source data & tools <source>`.

Contact
-------

.. container:: justify-text

   For questions about the database, contact `amrnetdashboard@gmail.com <mailto:amrnetdashboard@gmail.com>`_.

Database curators
-----------------

.. raw:: html

   <table class="curators-table">
   <thead><tr><th>Curator</th><th>Organism(s)</th><th>Role</th></tr></thead>
   <tbody>
   <tr><td class="cn">Natacha</td><td><em>S. aureus</em>, <em>S. pneumoniae</em></td><td><span class="badge curator">Curator</span></td></tr>
   <tr><td class="cn">Ebenn</td><td><em>Shigella</em> + EIEC, <em>E. coli</em></td><td><span class="badge curator">Curator</span></td></tr>
   <tr><td class="cn">Zoe</td><td><em>Salmonella</em> (all)</td><td><span class="badge curator">Curator</span></td></tr>
   <tr><td class="cn">Kat</td><td><em>K. pneumoniae</em></td><td><span class="badge admin">Curator &middot; Curator admin</span></td></tr>
   <tr><td class="cn">Louise</td><td>All organisms</td><td><span class="badge admin">Curator admin</span></td></tr>
   <tr><td class="cn">Vandana</td><td>All organisms</td><td><span class="badge admin">Curator admin</span></td></tr>
   </tbody>
   </table>

Database comparison (AMRnet v1 vs AMRnet v2)
---------------------------------------------

.. container:: justify-text

   Number of records per collection in the AMRnet (v1) database and the AMRnet (v2) database.
   To update or extend this table, edit ``docs/database_counts.csv`` (one row per collection, keep ``All pathogens`` last).

.. csv-table::
   :file: database_counts.csv
   :header-rows: 1
   :class: db-compare

Accessing the database
----------------------

.. container:: justify-text

   - **Dashboard download:** the *Download database (TSV format)* button at the bottom of each organism page returns the
     full sample-level dataset for that organism.
   - **Flat files and REST API:** see :doc:`Data access <data>` for the public S3 bucket and the API at
     `api.amrnet.org <https://api.amrnet.org>`_.

Contents
--------

.. container:: justify-text

   Organism-specific fields and definitions are described on the :doc:`Individual pathogen details <pathogen>` page.
   Please cite the upstream source databases and typing tools, as well as AMRnet, when using these data
   (see :doc:`Citation, Code and License <index>`).
