/**
 * Read a downloaded Enterobase strain into the columns the rules name.
 *
 * The Enterobase side had the same break the Pathogenwatch side had: the
 * download hands back the straindata record exactly as the API served it
 * (``engine/download/enterobase.js`` adds only ``_barcode``, by design — the
 * download module interprets nothing), and the API's vocabulary is not the
 * one ``SOURCE_COLUMNS.enterobase`` reads. The API says ``sample_accession``,
 * ``country``, ``lab_contact``; the column map says ``Sample_accessions``,
 * ``Country``, ``Lab Contact``, because it was written from the strain export
 * a curator uploads. So not one rule fired on a downloaded row — not the
 * country rules, not the date rule, not the MLST rule, not duplicate
 * detection. This is the translation, and it is the counterpart of
 * ``genomeRow`` in analyses.js.
 *
 * Three things the API does differently from the export, each measured on the
 * 1.3 million rows already downloaded rather than assumed:
 *
 *   - ``collection_date`` is **the day of the month**, not a date: an integer
 *     1 to 31 in all 9,642 rows that carry one, alongside ``collection_year``
 *     and ``collection_month``. Passed through as-is it reads as the year
 *     '1', which ``parseCollectionDate`` rightly rejects. So the date is
 *     composed here, to whichever precision the strain has.
 *   - An ST is a **negative** ``st_id`` when Enterobase has none to give —
 *     0.33% of strains, 198 of 60,000 E. coli and 211 of 60,000 Salmonella.
 *     That is the API's way of writing what the export writes as ``-ve``, and
 *     both mean no ST. Left alone it would come out as 'ST-87496', which is
 *     both wrong and a convincing imitation of the old hyphenated prefix.
 *   - An absent accession is written three ways — ``null``, ``''`` and the
 *     string ``'NA'``. Only the two accession fields ever hold 'NA' (checked
 *     across every field of 40,000 strains), so blanking it is scoped to
 *     them and no country code is harmed.
 *
 * The ``HC*`` clustering columns are not in straindata either, and two
 * collections are cut by them: senterica is HC2850 = 2 and shige labels its
 * lineages by HC400. They hang off the strain's cgMLST ST and are fetched
 * separately by hiercc.js, which leaves the result on ``strain.hierCC``; this
 * reads it out under the ``d`` names Enterobase uses, because
 * ``normaliseHcColumns`` is the one place that decides they become ``HC``.
 * A strain with no clustering fetched simply has no such columns, exactly as
 * before, so the two stages stay independent.
 *
 * ``Pathovar`` is the one field the API does not serve at all, and it is how
 * the E. coli database is split into the ecoli, decoli and shige
 * collections. Enterobase computes it in its phylotypes pipeline and shows it
 * only in the web interface, so it comes from an export read by pathovar.js
 * and is written here when that has been attached. Without it decoli is empty
 * and shige holds no EIEC. The nearest things the API does serve are E.
 * coli's ``path_nonpath`` and ``simple_disease``, which are neither
 * pathotypes nor a substitute, and are passed through under their own names.
 */

/** Trim to a string; null and undefined become ''. */
import { O_ANTIGEN, H_ANTIGEN } from './seroped.js';

const str = value => (value == null ? '' : String(value).trim());

/**
 * The same, but reading Enterobase's three spellings of "no accession".
 *
 * @param {*} value A raw accession.
 * @returns {string} The accession, or '' where there is none.
 */
function accession(value) {
  const text = str(value);
  return text.toUpperCase() === 'NA' ? '' : text;
}

/** Zero-pad a month or day to two digits. */
const pad = value => String(value).padStart(2, '0');

/**
 * The typing schemes straindata carries, under the names the export uses.
 *
 * MLST_Achtman is the seven-locus ST — the one the dashboard groups by, and
 * the only one any rule reads. The rest are kept because they are in the
 * payload and a curator looking at a strain wants them.
 */
export const ST_SCHEMES = ['MLST_Achtman', 'rMLST', 'cgMLST', 'cgMLST_v2', 'wgMLST'];

/**
 * One scheme's entry for a strain.
 *
 * @param {object} strain A straindata record.
 * @param {string} scheme A scheme_name, e.g. 'MLST_Achtman'.
 * @returns {object|null} The entry, or null where the strain has none.
 */
export function stEntry(strain, scheme) {
  const entries = Array.isArray(strain?.sts) ? strain.sts : [];
  return entries.find(entry => entry?.scheme_name === scheme) ?? null;
}

/**
 * One scheme's ST for a strain.
 *
 * @param {object} strain A straindata record.
 * @param {string} scheme A scheme_name, e.g. 'MLST_Achtman'.
 * @returns {string} The ST, or '' where Enterobase has none to give.
 */
export function stOf(strain, scheme) {
  const id = stEntry(strain, scheme)?.st_id;
  // A negative id is Enterobase saying it could not assign one.
  if (typeof id !== 'number' || !Number.isFinite(id) || id < 0) return '';
  return String(id);
}

/**
 * A strain's collection date, to whichever precision it has.
 *
 * @param {object} strain A straindata record.
 * @returns {string} 'YYYY-MM-DD', 'YYYY-MM', 'YYYY', or '' with no year.
 */
export function collectionDate(strain) {
  const year = Number(strain?.collection_year);
  if (!Number.isInteger(year) || year <= 0) return '';

  const month = Number(strain?.collection_month);
  if (!Number.isInteger(month) || month < 1 || month > 12) return String(year);

  const day = Number(strain?.collection_date);
  if (!Number.isInteger(day) || day < 1 || day > 31) return `${year}-${pad(month)}`;

  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * The species name, without the identification confidence.
 *
 * straindata gives 'Salmonella enterica;100.0%' in ``top_species``; E. coli
 * strains also carry a plain ``species``. Both are kept, one named and one
 * verbatim, so nothing is lost and nothing has to be parsed downstream.
 *
 * @param {object} strain A straindata record.
 * @returns {string} The species name.
 */
export function speciesOf(strain) {
  const named = str(strain?.species);
  if (named !== '') return named;
  return str(strain?.top_species).split(';')[0].trim();
}

/**
 * Flatten a downloaded Enterobase strain into one row of columns.
 *
 * @param {object} strain A straindata record, as `download()` stored it.
 * @returns {object} One row, in the vocabulary SOURCE_COLUMNS.enterobase reads.
 */
export function strainRow(strain) {
  const mlst = stEntry(strain, 'MLST_Achtman');

  const row = {
    // Identity. Sample_accessions is what the column map reads as both the
    // identity and the thing duplicates are counted on.
    Sample_accessions: accession(strain?.sample_accession),
    Secondary_sample_accessions: accession(strain?.secondary_sample_accession),
    Uberstrain: str(strain?.uberstrain),
    Strain_barcode: str(strain?.strain_barcode ?? strain?._barcode),
    Assembly_barcode: str(strain?.assembly_barcode),
    Name: str(strain?.strain_name),

    // Where and when.
    Country: str(strain?.country),
    Continent: str(strain?.continent),
    Region: str(strain?.region),
    City: str(strain?.city),
    County: str(strain?.county),
    Postcode: str(strain?.postcode),
    Latitude: str(strain?.latitude),
    Longitude: str(strain?.longitude),
    Collection_date: collectionDate(strain),
    Collection_year: str(strain?.collection_year),
    Collection_month: str(strain?.collection_month),
    Collection_day: str(strain?.collection_date),

    // Who and what from.
    'Lab Contact': str(strain?.lab_contact),
    Source_niche: str(strain?.source_niche),
    Source_type: str(strain?.source_type),
    Source_details: str(strain?.source_details),
    Comment: str(strain?.comment),

    // Typing. `Serotype` is what every dashboard reads for a serotype, so
    // Salmonella uses the same name as E. coli and S. pneumoniae rather than
    // one of its own. For Salmonella the value is Enterobase's SISTR call —
    // not SeqSero2, which Enterobase computes but does not serve over the
    // API. straindata's `serotype` is the curated form, which also marks an
    // inferred call as 'Typhimurium (predicted)', and is kept whole.
    Serotype: str(strain?.serotype),
    ST_Complex: str(mlst?.st_complex),
    Lineage: str(mlst?.lineage),

    // Assembly.
    Species: speciesOf(strain),
    Top_species: str(strain?.top_species),
    Assembly_status: str(strain?.assembly_status),
    N50: str(strain?.n50),
    Version: str(strain?.version),
  };

  for (const scheme of ST_SCHEMES) row[scheme] = stOf(strain, scheme);

  // The clustering, when hiercc.js has fetched it. The `d` names are kept so
  // that normaliseHcColumns is still the only thing that renames them.
  const hierCC = strain?.hierCC;
  if (hierCC?.levels) {
    for (const [level, value] of Object.entries(hierCC.levels)) row[level] = value;
  }
  if (hierCC?.linCode) row.LINcode = hierCC.linCode;

  // One column per drug class, when amr.js has fetched them. These are the
  // columns every resistance figure reads — client/src/util/resistance.js
  // looks up `genome[rule.column]` by class name — so they are written as
  // Enterobase names them rather than mapped to a fixed list, which would
  // silently drop a class AMRFinderPlus started reporting.
  for (const [drugClass, determinants] of Object.entries(strain?.amr ?? {})) {
    row[drugClass] = determinants;
  }

  // The O and H antigens, when seroped.js has harvested them. filters.js
  // reads these two column names to build the O and H prevalence views.
  if (strain?.seroped) {
    if (strain.seroped.O) row[O_ANTIGEN] = strain.seroped.O;
    if (strain.seroped.H) row[H_ANTIGEN] = strain.seroped.H;
  }

  // The Pathovar, when pathovar.js has read it out of an Enterobase export.
  // straindata does not carry it, and no documented endpoint serves it.
  const pathovar = str(strain?.pathovar);
  if (pathovar !== '') row.Pathovar = pathovar;

  // E. coli only, and the nearest thing straindata has to a Pathovar.
  for (const [key, column] of [
    ['path_nonpath', 'Path_nonpath'],
    ['simple_disease', 'Simple_disease'],
    ['serological_group', 'Serological_group'],
    ['ecor', 'ECOR'],
  ]) {
    if (key in (strain ?? {})) row[column] = str(strain[key]);
  }

  return row;
}
