import { Alert, Box, CircularProgress, MenuItem, Select, Typography } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { ComposableMap, Geographies, Geography, Sphere } from 'react-simple-maps';
import geography from '../../../../assets/world-50m.json';
import { fetchGLASSData } from '../../../../data/glass_data';
import { useAppSelector } from '../../../../stores/hooks';
import {
  AVAILABILITY_BANDS,
  DATA_SOURCES,
  MIN_GENOMES_PER_YEAR,
  MIN_GENOMES_TOTAL,
  availabilityFunnel,
  bandOf,
  buildAvailability,
  whoPhenotypicFor,
} from '../../../../util/dataAvailability';
import { CitationTooltip } from '../../Shared/CitationTooltip';
import { PlottingOptionsHeader } from '../../Shared/PlottingOptionsHeader';
import { PlottingOptionsPanel } from '../../Shared/PlottingOptionsPanel';
import { useStyles } from './DataAvailabilityGraphMUI';

const NO_GENOMES = '#f0f0f0';

const VIEWS = [
  { id: 'funnel', label: 'Where a comparison is possible' },
  { id: 'map', label: 'Map of data availability' },
  { id: 'timeline', label: 'Country timeline, year by year' },
];

const STREAM_COLOURS = {
  genomes: '#1565c0',
  phenotypic: '#6a1b9a',
  consumption: '#ef6c00',
  all: '#1b5e20',
};

/**
 * What data exists, country by country, and where the three streams overlap in
 * time.
 *
 * This replaces the direct consumption-against-resistance comparison as the
 * panel's opening view. That comparison was a scatter with no relationship in
 * it, which reads to a policy audience as "these data are useless" when the
 * true finding is "the data needed to answer this question are not
 * collected in the same countries, for the same pathogens, in the same years".
 * Making the gap itself the figure says the second thing, and it is the thing
 * we can defend.
 */
export const DataAvailabilityGraph = ({ showFilter, setShowFilter, filterButtonRef }) => {
  const classes = useStyles();
  const [view, setView] = useState('funnel');
  const [glass, setGlass] = useState(null);
  const [glassError, setGlassError] = useState(null);

  const organism = useAppSelector(state => state.dashboard.organism);
  const rawOrganismData = useAppSelector(state => state.graph.rawOrganismData);

  useEffect(() => {
    let cancelled = false;
    setGlassError(null);
    fetchGLASSData()
      .then(data => {
        if (!cancelled) setGlass(data);
      })
      .catch(error => {
        if (!cancelled) setGlassError(error?.message ?? 'unknown error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const indicators = useMemo(() => whoPhenotypicFor(organism), [organism]);

  const availability = useMemo(() => {
    if (!glass) return null;
    const phenotypicByIndicator = Object.fromEntries(
      indicators.map(indicator => [indicator.code, glass.resistance?.[indicator.key] ?? []]),
    );
    return buildAvailability({
      genomeRows: Array.isArray(rawOrganismData) ? rawOrganismData : [],
      phenotypicByIndicator,
      consumptionRecords: glass.consumption ?? [],
    });
  }, [glass, indicators, rawOrganismData]);

  const funnel = useMemo(() => (availability ? availabilityFunnel(availability.countries) : []), [availability]);

  /**
   * Where the WHO streams were actually read from, and how current they are.
   *
   * fetchGLASSData prefers a cached copy held in our own database and only
   * falls back to the live GHO API, so a stale cache would quietly shrink
   * every figure on this page. Stating the source and the latest year it
   * contains makes that visible instead.
   */
  const provenance = useMemo(() => {
    if (!glass) return null;
    const span = records => {
      const years = (records ?? []).map(record => record?.year).filter(Number.isFinite);
      if (years.length === 0) return null;
      return {
        from: Math.min(...years),
        to: Math.max(...years),
        countries: new Set((records ?? []).map(record => record?.countryCode).filter(Boolean)).size,
      };
    };
    return {
      source: glass.source === 'mongodb' ? 'a cached copy in the AMRnet database' : 'the WHO GHO API directly',
      consumption: span(glass.consumption),
      phenotypic: span(indicators.flatMap(indicator => glass.resistance?.[indicator.key] ?? [])),
    };
  }, [glass, indicators]);

  const indicatorLabelByCode = useMemo(
    () => Object.fromEntries(indicators.map(indicator => [indicator.code, indicator.label])),
    [indicators],
  );

  const years = useMemo(() => {
    if (!availability) return [];
    const all = new Set();
    availability.countries.forEach(country => {
      country.genomeYears.forEach(year => all.add(year));
      country.phenotypicYears.forEach(year => all.add(year));
      country.consumptionYears.forEach(year => all.add(year));
    });
    // Consumption begins in 2016, so earlier years can never complete the set.
    // Showing from 2010 keeps the genomic series visible without a decade of
    // columns that cannot contain an overlap.
    return [...all].filter(year => year >= 2010).sort((a, b) => a - b);
  }, [availability]);

  const optionsPanel = (
    <PlottingOptionsPanel show={showFilter} anchorRef={filterButtonRef} className={classes.optionsPanel}>
      <PlottingOptionsHeader onClose={() => setShowFilter(false)} className={classes.optionsHeader} />
      <Box>
        <Typography variant="caption" fontWeight={600} component="div" gutterBottom>
          Show
        </Typography>
        <Select fullWidth size="small" value={view} onChange={event => setView(event.target.value)}>
          {VIEWS.map(option => (
            <MenuItem key={option.id} value={option.id}>
              {option.label}
            </MenuItem>
          ))}
        </Select>
      </Box>
    </PlottingOptionsPanel>
  );

  if (glassError) {
    return (
      <Box className={classes.graphWrapper}>
        <Alert severity="warning">
          Could not reach the WHO Global Health Observatory ({glassError}). The phenotypic and consumption streams are
          unavailable, so data availability cannot be assessed right now.
        </Alert>
      </Box>
    );
  }

  if (!availability) {
    return (
      <Box className={classes.spinner}>
        <CircularProgress size={22} />
        <Typography variant="body2" color="textSecondary">
          Loading WHO GLASS resistance and consumption data…
        </Typography>
      </Box>
    );
  }

  const { countries } = availability;
  const withGenomes = countries.filter(country => country.hasGenomes);
  const comparable = countries.filter(country => country.comparable);
  const maxFunnel = funnel[0]?.count ?? 0;
  const totalGenomes = countries.reduce((sum, country) => sum + country.genomes, 0);

  return (
    <Box className={classes.graphWrapper}>
      {optionsPanel}

      {/* The headline is the same three numbers whichever view is open, so the
          reader never loses the scale of the gap while exploring it. */}
      <Box className={classes.headlineRow}>
        <Box className={classes.headlineCard} sx={{ borderLeft: `4px solid ${STREAM_COLOURS.genomes}` }}>
          <Typography variant="caption" color="textSecondary">
            Countries with genomes
          </Typography>
          <Typography className={classes.headlineValue}>{withGenomes.length}</Typography>
          <Typography variant="caption" color="textSecondary">
            at least {MIN_GENOMES_TOTAL} genomes, {totalGenomes.toLocaleString()} in all
          </Typography>
        </Box>
        <Box className={classes.headlineCard} sx={{ borderLeft: `4px solid ${STREAM_COLOURS.phenotypic}` }}>
          <Typography variant="caption" color="textSecondary">
            WHO phenotypic indicators
          </Typography>
          <Typography className={classes.headlineValue}>{indicators.length}</Typography>
          <Typography variant="caption" color="textSecondary">
            {indicators.length === 0
              ? 'WHO publishes none for this organism'
              : `pathogen-drug pair${indicators.length === 1 ? '' : 's'} published`}
          </Typography>
        </Box>
        <Box className={classes.headlineCard} sx={{ borderLeft: `4px solid ${STREAM_COLOURS.all}` }}>
          <Typography variant="caption" color="textSecondary">
            Comparison possible in
          </Typography>
          <Typography className={classes.headlineValue} sx={{ color: comparable.length === 0 ? '#c62828' : 'inherit' }}>
            {comparable.length}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            all three streams in one shared year
          </Typography>
        </Box>
      </Box>

      {indicators.length === 0 && (
        <Alert severity="error" icon={false}>
          <Typography variant="body2" fontWeight={600} gutterBottom>
            WHO publishes no country-level resistance indicator for this organism.
          </Typography>
          <Typography variant="body2">
            The Global Health Observatory catalogue of 3,095 indicators contains phenotypic AMR series for{' '}
            <em>E. coli</em> (third-generation cephalosporins), <em>S. aureus</em> (methicillin) and{' '}
            <em>N. gonorrhoeae</em> only. There is no Klebsiella, pneumococcus, Salmonella or Shigella indicator, so
            however many genomes we hold, there is nothing published to compare them against. That is a gap in what is
            collected and released, not in this dashboard.
          </Typography>
        </Alert>
      )}

      {view === 'funnel' && (
        <>
          <Box className={classes.sectionTitle}>
            <Typography variant="body2" fontWeight={600}>
              From genomes held to a comparison that can actually be made
            </Typography>
            <CitationTooltip
              reference={DATA_SOURCES.phenotypic}
              extra="Each stage is a subset of the one above it, so the drop between two bars is the cost of that single requirement."
            />
          </Box>

          <Box>
            {funnel.map(stage => (
              <Box key={stage.key} className={classes.funnelRow}>
                <Typography variant="caption" className={classes.funnelLabel} color="textSecondary">
                  {stage.label}
                </Typography>
                <Box className={classes.funnelBarTrack}>
                  {/* Where the chain has already collapsed, show how many
                      countries hold this stream on its own, so a zero reads as
                      "unreachable" rather than "does not exist". */}
                  {stage.independent > stage.count && (
                    <Box
                      className={classes.funnelBar}
                      sx={{
                        width: maxFunnel > 0 ? `${(stage.independent / maxFunnel) * 100}%` : 0,
                        backgroundColor: STREAM_COLOURS.genomes,
                        opacity: 0.16,
                        position: 'absolute',
                        inset: 0,
                      }}
                    />
                  )}
                  <Box
                    className={classes.funnelBar}
                    sx={{
                      width: maxFunnel > 0 ? `${(stage.count / maxFunnel) * 100}%` : 0,
                      backgroundColor: stage.key === 'usable' ? STREAM_COLOURS.all : STREAM_COLOURS.genomes,
                      opacity: stage.key === 'usable' ? 1 : 0.55,
                      position: 'relative',
                    }}
                  />
                </Box>
                <Typography variant="body2" className={classes.funnelCount}>
                  {stage.count}
                  {stage.independent > stage.count && (
                    <Typography variant="caption" component="span" color="textSecondary">
                      {' '}
                      ({stage.independent})
                    </Typography>
                  )}
                </Typography>
              </Box>
            ))}
          </Box>

          <Typography variant="caption" color="textSecondary" component="div">
            {maxFunnel === 0
              ? 'No country has enough genomes under the current filters.'
              : `Of ${maxFunnel} countries where we hold at least ${MIN_GENOMES_TOTAL} genomes, ${comparable.length} have all three data streams reporting in the same year with at least ${MIN_GENOMES_PER_YEAR} genomes in it. ` +
                (comparable.length > 0
                  ? `Those are: ${comparable
                      .slice(0, 12)
                      .map(country => country.name)
                      .join(', ')}${comparable.length > 12 ? `, and ${comparable.length - 12} more` : ''}.`
                  : '')}
            {funnel.some(stage => stage.independent > stage.count) &&
              ' A figure in brackets is how many countries hold that stream on its own, ignoring the requirements above it: the stream exists, the chain just cannot reach it.'}
          </Typography>

          {indicators.length > 0 && (
            <Box>
              <Typography variant="caption" fontWeight={600} component="div">
                Indicators WHO publishes for this organism
              </Typography>
              {indicators.map(indicator => {
                const reporting = countries.filter(country =>
                  country.indicators.some(entry => entry.key === indicator.code),
                );
                return (
                  <Typography key={indicator.code} variant="caption" color="textSecondary" component="div">
                    {indicator.label} ({indicator.code}) — {reporting.length} of our countries report it
                  </Typography>
                );
              })}
            </Box>
          )}
        </>
      )}

      {view === 'map' && (
        <>
          <Box className={classes.sectionTitle}>
            <Typography variant="body2" fontWeight={600}>
              How complete the picture is, by country
            </Typography>
            <CitationTooltip
              reference={DATA_SOURCES.countryCodes}
              extra="Our genome data is joined to WHO data on ISO3 country codes, because WHO keys on ISO3 and our country names come from several upstream pipelines."
            />
          </Box>

          <Box sx={{ width: '100%' }}>
            <ComposableMap
              projection="geoEqualEarth"
              projectionConfig={{ scale: 150 }}
              width={800}
              height={360}
              style={{ width: '100%', height: 'auto' }}
            >
              <Sphere stroke="#e0e0e0" strokeWidth={0.5} fill="transparent" />
              <Geographies geography={geography}>
                {({ geographies }) =>
                  geographies.map(geo => {
                    const iso3 = geo.properties?.ISO_A3;
                    const country = iso3 ? availability.byIso3.get(iso3) : null;
                    const band = AVAILABILITY_BANDS.find(entry => entry.id === bandOf(country));
                    const name = geo.properties?.NAME ?? iso3;
                    const title = !country
                      ? `${name}: no genomes in AMRnet`
                      : [
                          `${name}: ${country.genomes.toLocaleString()} genomes`,
                          `genome years ${country.genomeYears.size ? `${Math.min(...country.genomeYears)}–${Math.max(...country.genomeYears)}` : 'none'}`,
                          `WHO phenotypic: ${country.phenotypicYears.length ? country.phenotypicYears.join(', ') : 'none'}`,
                          `consumption: ${country.consumptionYears.length ? country.consumptionYears.join(', ') : 'none'}`,
                          `shared years: ${country.sharedYearsQualifying.length ? country.sharedYearsQualifying.join(', ') : 'none'}`,
                        ].join('\n');
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        fill={band?.colour ?? NO_GENOMES}
                        stroke="#ffffff"
                        strokeWidth={0.3}
                        style={{
                          default: { outline: 'none' },
                          hover: { outline: 'none', opacity: 0.75 },
                          pressed: { outline: 'none' },
                        }}
                      >
                        <title>{title}</title>
                      </Geography>
                    );
                  })
                }
              </Geographies>
            </ComposableMap>
          </Box>

          <Box className={classes.legendRow}>
            {AVAILABILITY_BANDS.map(band => (
              <Box key={band.id} className={classes.legendItem}>
                <Box className={classes.legendBox} sx={{ backgroundColor: band.colour }} />
                <Typography variant="caption">{band.label}</Typography>
              </Box>
            ))}
            <Box className={classes.legendItem}>
              <Box className={classes.legendBox} sx={{ backgroundColor: NO_GENOMES }} />
              <Typography variant="caption">No genomes</Typography>
            </Box>
          </Box>

          <Typography variant="caption" color="textSecondary" component="div">
            Hover a country for its genome count, the years each stream covers, and which years all three share.
          </Typography>
        </>
      )}

      {view === 'timeline' && (
        <>
          <Box className={classes.sectionTitle}>
            <Typography variant="body2" fontWeight={600}>
              Which streams report in which year
            </Typography>
            <CitationTooltip
              reference={DATA_SOURCES.consumption}
              extra="One row per country, one column per year. A year is only usable when all three marks are present in the same column."
            />
          </Box>

          <Box className={classes.legendRow}>
            {[
              { colour: STREAM_COLOURS.genomes, label: `Genomes (≥${MIN_GENOMES_PER_YEAR} that year)` },
              { colour: STREAM_COLOURS.phenotypic, label: 'WHO phenotypic' },
              { colour: STREAM_COLOURS.consumption, label: 'Antibiotic consumption' },
              { colour: STREAM_COLOURS.all, label: 'All three' },
            ].map(entry => (
              <Box key={entry.label} className={classes.legendItem}>
                <Box className={classes.legendBox} sx={{ backgroundColor: entry.colour }} />
                <Typography variant="caption">{entry.label}</Typography>
              </Box>
            ))}
          </Box>

          <Box className={classes.timelineScroll}>
            <table className={classes.timelineTable}>
              <thead>
                <tr>
                  <th className={classes.countryCell}>Country</th>
                  <th>Genomes</th>
                  {years.map(year => (
                    <th key={year} className={classes.yearCell}>
                      {`'${String(year).slice(2)}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {withGenomes.map(country => (
                  <tr key={country.iso3}>
                    <td className={classes.countryCell} title={
                      country.spellings.length > 1
                        ? `Our data spells this country ${country.spellings.length} ways: ${country.spellings.join(', ')}`
                        : country.name
                    }>
                      {country.name}
                      {country.spellings.length > 1 && ` (${country.spellings.length} spellings)`}
                    </td>
                    <td>{country.genomes.toLocaleString()}</td>
                    {years.map(year => {
                      const g = country.genomeYearsQualifying.has(year);
                      const p = country.phenotypicYears.includes(year);
                      const c = country.consumptionYears.includes(year);
                      const count = g && p && c ? 3 : [g, p, c].filter(Boolean).length;
                      if (count === 0) return <td key={year} className={classes.yearCell} />;
                      const colour =
                        count === 3
                          ? STREAM_COLOURS.all
                          : g
                            ? STREAM_COLOURS.genomes
                            : p
                              ? STREAM_COLOURS.phenotypic
                              : STREAM_COLOURS.consumption;
                      const present = [g && 'genomes', p && 'phenotypic', c && 'consumption']
                        .filter(Boolean)
                        .join(' + ');
                      return (
                        <td key={year} className={classes.yearCell}>
                          <Box
                            className={classes.streamDot}
                            sx={{ backgroundColor: colour, opacity: count === 3 ? 1 : 0.45 }}
                            title={`${country.name} ${year}: ${present}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>

          <Typography variant="caption" color="textSecondary" component="div">
            Sorted by how many streams a country has, then by how many usable shared years. A solid dark green column is
            a country-year where the comparison can be made.
          </Typography>
        </>
      )}

      {/* The limits belong on the figure, not in a methods note nobody opens. */}
      <Box className={classes.caveats}>
        <Typography variant="caption" fontWeight={600} component="div">
          What these counts do and do not include
        </Typography>
        <ul>
          <li>
            <Typography variant="caption">
              Antibiotic consumption is <strong>total use only</strong>. WHO publishes a split by AWaRe category but not
              by antibiotic class, so national use cannot be matched to the drug a resistance figure refers to. Any
              apparent relationship between the two is therefore between a specific resistance and all antibiotic use
              together.
            </Typography>
          </li>
          <li>
            <Typography variant="caption">
              Genome counts follow the dashboard&apos;s current filters, including the selected year range. The figures above
              are for the data in view.
            </Typography>
          </li>
          {provenance && (
            <li>
              <Typography variant="caption">
                WHO data was read from {provenance.source}.
                {provenance.consumption &&
                  ` Consumption covers ${provenance.consumption.from}–${provenance.consumption.to} for ${provenance.consumption.countries} countries`}
                {provenance.phenotypic &&
                  `; the phenotypic indicators cover ${provenance.phenotypic.from}–${provenance.phenotypic.to} for ${provenance.phenotypic.countries} countries`}
                . A cached copy that has fallen behind WHO&apos;s current release makes every count on this page too low, so
                check these spans against the GHO API before quoting a figure.
              </Typography>
            </li>
          )}
          {availability.multipleSpellings.length > 0 && (
            <li>
              <Typography variant="caption">
                {availability.multipleSpellings.length} countries are spelled more than one way in our genome data and
                have been merged here, the widest being{' '}
                {availability.multipleSpellings[0].name} with {availability.multipleSpellings[0].spellings.length} (
                {availability.multipleSpellings[0].spellings.join(', ')}). Left unmerged, each spelling is counted as a
                separate country and can fall under the minimum.
              </Typography>
            </li>
          )}
          {availability.excluded.length > 0 && (
            <li>
              <Typography variant="caption">
                Excluded as not resolvable to a country:{' '}
                {availability.excluded
                  .map(entry => `${entry.value} (${entry.count.toLocaleString()} genomes)`)
                  .join(', ')}
                .
              </Typography>
            </li>
          )}
          {availability.unresolved.length > 0 && (
            <li>
              <Typography variant="caption" sx={{ color: '#c62828' }}>
                Not matched to any country and not knowingly excluded, so missing from every figure above:{' '}
                {availability.unresolved
                  .map(entry => `${entry.value} (${entry.count.toLocaleString()} genomes)`)
                  .join(', ')}
                . This is a data-cleaning gap, not a finding.
              </Typography>
            </li>
          )}
          <li>
            <Typography variant="caption">
              A country can hold genomes from territories that do not report to GLASS separately, and WHO indicator
              years are the reporting year rather than the year of isolation. Both loosen the alignment a shared year
              implies.
            </Typography>
          </li>
        </ul>
        <Box sx={{ display: 'flex', alignItems: 'center', columnGap: '6px', marginTop: '6px' }}>
          <Typography variant="caption" fontWeight={600}>
            Sources
          </Typography>
          <CitationTooltip reference={DATA_SOURCES.genomes} />
          <CitationTooltip reference={DATA_SOURCES.phenotypic} />
          <CitationTooltip reference={DATA_SOURCES.consumption} />
          <CitationTooltip reference={DATA_SOURCES.countryCodes} />
          <Typography variant="caption" color="textSecondary">
            AMRnet genomes; WHO GHO GLASS resistance and GLASS-AMC consumption (CC BY-NC-SA 3.0 IGO); World Bank country
            classifications (CC BY 4.0)
            {Object.keys(indicatorLabelByCode).length > 0 &&
              `; indicators ${Object.keys(indicatorLabelByCode).join(', ')}`}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};
