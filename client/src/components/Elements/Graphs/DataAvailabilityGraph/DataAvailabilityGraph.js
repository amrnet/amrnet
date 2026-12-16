import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  CircularProgress,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import { ExpandMore } from '@mui/icons-material';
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
  // One sentence that states the finding, then the figure. Everything that
  // qualifies the number lives in the notes below it, collapsed, because a
  // reader who has not yet grasped the point will not read a caveat first.
  const headline =
    indicators.length === 0
      ? `WHO publishes no resistance indicator for this organism, so none of our ${withGenomes.length} countries can be compared.`
      : maxFunnel === 0
        ? 'No country has enough genomes under the current filters.'
        : `We hold genomes from ${withGenomes.length} countries. A comparison against WHO data is possible in ${comparable.length}.`;

  return (
    <Box className={classes.graphWrapper}>
      {optionsPanel}

      <Typography className={classes.headline}>
        {headline}
        <CitationTooltip
          reference={DATA_SOURCES.phenotypic}
          extra="A comparison needs three things in the same country and the same year: our genomes, a WHO resistance figure, and national antibiotic use."
          sx={{ marginLeft: '6px' }}
        />
      </Typography>

      {indicators.length === 0 && (
        <Alert severity="warning" icon={false} className={classes.plainAlert}>
          WHO publishes country-level resistance for <em>E. coli</em>, <em>S. aureus</em> and <em>N. gonorrhoeae</em>{' '}
          only &mdash; not for Klebsiella, pneumococcus, Salmonella or Shigella. However many genomes we hold, there is
          nothing published to compare them against. That is a gap in what is collected, not in this dashboard.
        </Alert>
      )}

      {view === 'funnel' && (
        <>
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

          {comparable.length > 0 && (
            <Typography variant="caption" color="textSecondary" component="div">
              {comparable
                .slice(0, 10)
                .map(country => country.name)
                .join(', ')}
              {comparable.length > 10 && `, and ${comparable.length - 10} more`}.
            </Typography>
          )}
        </>
      )}

      {view === 'map' && (
        <>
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
                          `WHO resistance: ${country.phenotypicYears.length ? country.phenotypicYears.join(', ') : 'none'}`,
                          `antibiotic use: ${country.consumptionYears.length ? country.consumptionYears.join(', ') : 'none'}`,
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
            Hover a country for the years each stream covers.
          </Typography>
        </>
      )}

      {view === 'timeline' && (
        <>
          <Box className={classes.legendRow}>
            {[
              { colour: STREAM_COLOURS.all, label: 'All three in that year' },
              { colour: STREAM_COLOURS.genomes, label: `Genomes (≥${MIN_GENOMES_PER_YEAR})` },
              { colour: STREAM_COLOURS.phenotypic, label: 'WHO resistance' },
              { colour: STREAM_COLOURS.consumption, label: 'Antibiotic use' },
            ].map(entry => (
              <Box key={entry.label} className={classes.legendItem}>
                <Box
                  className={classes.legendBox}
                  sx={{ backgroundColor: entry.colour, opacity: entry.label.startsWith('All') ? 1 : 0.45 }}
                />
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
                    <td
                      className={classes.countryCell}
                      title={
                        country.spellings.length > 1
                          ? `Our data spells this country ${country.spellings.length} ways: ${country.spellings.join(', ')}`
                          : country.name
                      }
                    >
                      {country.name}
                      {country.spellings.length > 1 && ` (${country.spellings.length} spellings)`}
                    </td>
                    <td>{country.genomes.toLocaleString()}</td>
                    {years.map(year => {
                      const g = country.genomeYearsQualifying.has(year);
                      const p = country.phenotypicYears.includes(year);
                      const c = country.consumptionYears.includes(year);
                      const count = [g, p, c].filter(Boolean).length;
                      if (count === 0) return <td key={year} className={classes.yearCell} />;
                      const colour =
                        count === 3
                          ? STREAM_COLOURS.all
                          : g
                            ? STREAM_COLOURS.genomes
                            : p
                              ? STREAM_COLOURS.phenotypic
                              : STREAM_COLOURS.consumption;
                      const present = [g && 'genomes', p && 'WHO resistance', c && 'antibiotic use']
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
            A dark green column is a year where the comparison can be made.
          </Typography>
        </>
      )}

      {/* Collapsed by default. The limits still have to be on the figure
          rather than in a methods note nobody opens, but putting them in front
          of the finding buried it. */}
      <Accordion disableGutters elevation={0} className={classes.notes}>
        <AccordionSummary expandIcon={<ExpandMore fontSize="small" />}>
          <Typography variant="caption" fontWeight={600}>
            How this is counted, and where the data comes from
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <ul className={classes.notesList}>
            <li>
              <Typography variant="caption">
                A country counts once it has {MIN_GENOMES_TOTAL} genomes, and a year counts once it has{' '}
                {MIN_GENOMES_PER_YEAR}. A figure in brackets is how many countries hold that stream on its own, ignoring
                the requirements above it.
              </Typography>
            </li>
            <li>
              <Typography variant="caption">
                Antibiotic use is <strong>total use only</strong>. WHO splits it by AWaRe category but not by antibiotic
                class, so national use cannot be matched to the drug a resistance figure refers to.
              </Typography>
            </li>
            <li>
              <Typography variant="caption">
                Genome counts follow the dashboard&apos;s current filters, the selected year range included.
              </Typography>
            </li>
            {indicators.length > 0 && (
              <li>
                <Typography variant="caption">
                  Indicators used:{' '}
                  {indicators
                    .map(indicator => {
                      const reporting = countries.filter(country =>
                        country.indicators.some(entry => entry.key === indicator.code),
                      ).length;
                      return `${indicator.label} (${indicator.code}, ${reporting} countries)`;
                    })
                    .join('; ')}
                  .
                </Typography>
              </li>
            )}
            {provenance && (
              <li>
                <Typography variant="caption">
                  WHO data was read from {provenance.source}.
                  {provenance.consumption &&
                    ` Antibiotic use covers ${provenance.consumption.from}–${provenance.consumption.to} for ${provenance.consumption.countries} countries`}
                  {provenance.phenotypic &&
                    `; resistance covers ${provenance.phenotypic.from}–${provenance.phenotypic.to} for ${provenance.phenotypic.countries} countries`}
                  . A cached copy that has fallen behind WHO&apos;s current release makes every count here too low.
                </Typography>
              </li>
            )}
            {availability.multipleSpellings.length > 0 && (
              <li>
                <Typography variant="caption">
                  {availability.multipleSpellings.length} countries are spelled more than one way in our genome data and
                  have been merged, the widest being {availability.multipleSpellings[0].name} with{' '}
                  {availability.multipleSpellings[0].spellings.length}.
                </Typography>
              </li>
            )}
            {availability.excluded.length > 0 && (
              <li>
                <Typography variant="caption">
                  Excluded as not a country:{' '}
                  {availability.excluded
                    .map(entry => `${entry.value} (${entry.count.toLocaleString()})`)
                    .join(', ')}
                  .
                </Typography>
              </li>
            )}
            {availability.unresolved.length > 0 && (
              <li>
                <Typography variant="caption" sx={{ color: '#c62828' }}>
                  Not matched to any country, so missing from every figure above:{' '}
                  {availability.unresolved
                    .map(entry => `${entry.value} (${entry.count.toLocaleString()})`)
                    .join(', ')}
                  . This is a data-cleaning gap, not a finding.
                </Typography>
              </li>
            )}
            <li>
              <Typography variant="caption">
                WHO indicator years are the reporting year, not the year of isolation, which loosens the alignment a
                shared year implies.
              </Typography>
            </li>
          </ul>

          <Box className={classes.sourcesRow}>
            <Typography variant="caption" fontWeight={600}>
              Sources
            </Typography>
            <CitationTooltip reference={DATA_SOURCES.genomes} />
            <CitationTooltip reference={DATA_SOURCES.phenotypic} />
            <CitationTooltip reference={DATA_SOURCES.consumption} />
            <CitationTooltip reference={DATA_SOURCES.countryCodes} />
            <Typography variant="caption" color="textSecondary">
              AMRnet genomes; WHO GHO GLASS and GLASS-AMC (CC BY-NC-SA 3.0 IGO); World Bank country classifications (CC
              BY 4.0)
            </Typography>
          </Box>
        </AccordionDetails>
      </Accordion>
    </Box>
  );
};
