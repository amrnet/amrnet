import { Box, Typography } from '@mui/material';
import { useMemo } from 'react';
import { ComposableMap, Geographies, Geography, Sphere } from 'react-simple-maps';
import geography from '../../../../assets/world-50m.json';
import { countryContext } from '../../../../util/countryVaccineContext';
import { coverageByGroup } from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';

const NO_DATA = '#f0f0f0';
const BELOW_MIN = '#d9d9d9';

/**
 * Coverage bands. Procurement decisions turn on thresholds, not on a smooth
 * gradient, so the scale is banded and the band edges are the ones a
 * programme argues about.
 */
const BANDS = [
  { max: 40, colour: '#b71c1c', label: '≤40%' },
  { max: 55, colour: '#ef6c00', label: '40–55%' },
  { max: 70, colour: '#fdd835', label: '55–70%' },
  { max: 85, colour: '#7cb342', label: '70–85%' },
  { max: Infinity, colour: '#1b5e20', label: '>85%' },
];

function bandColour(percent) {
  return BANDS.find(band => percent <= band.max).colour;
}

/**
 * Choropleth of vaccine coverage by country.
 *
 * A filter answers "what is coverage in Kenya"; a map answers "where would
 * this product work and where would it not", which is the question a regional
 * purchaser actually brings. Countries below the minimum genome count are
 * drawn in a distinct grey so a thin denominator never reads as a low result.
 */
export const CoverageMap = ({ items, countryOf, isTypeable, isCovered, minN = 20, formulationLabel, classes }) => {
  const byIso3 = useMemo(() => {
    const groups = coverageByGroup(
      items,
      item => countryContext(countryOf(item))?.iso3 ?? null,
      isTypeable,
      isCovered,
      minN,
    );
    return Object.fromEntries(groups.map(group => [group.key, group]));
  }, [items, countryOf, isTypeable, isCovered, minN]);

  const countriesShown = Object.values(byIso3).filter(group => group.sufficient).length;

  return (
    <>
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          {formulationLabel} coverage by country
        </Typography>
        <CitationTooltip
          reference="worldBankIncome"
          extra={`Each country is coloured by the share of its typeable genomes that the product covers. Countries with fewer than ${minN} typeable genomes are drawn in light grey, because a thin denominator should not read as a real result.`}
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
                const group = iso3 ? byIso3[iso3] : null;
                const fill = !group ? NO_DATA : group.sufficient ? bandColour(group.percent) : BELOW_MIN;
                const name = geo.properties?.NAME ?? iso3;
                const title = !group
                  ? `${name}: no genomes`
                  : group.sufficient
                    ? `${name}: ${group.percent}% covered (${group.covered}/${group.typeable})`
                    : `${name}: only ${group.typeable} typeable genomes (minimum ${minN})`;
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={fill}
                    stroke="#ffffff"
                    strokeWidth={0.3}
                    style={{ default: { outline: 'none' }, hover: { outline: 'none', opacity: 0.75 }, pressed: { outline: 'none' } }}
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
        {BANDS.map(band => (
          <Box key={band.label} className={classes.legendItem}>
            <Box className={classes.legendBox} sx={{ backgroundColor: band.colour }} />
            <Typography variant="caption">{band.label}</Typography>
          </Box>
        ))}
        <Box className={classes.legendItem}>
          <Box className={classes.legendBox} sx={{ backgroundColor: BELOW_MIN }} />
          <Typography variant="caption">N&lt;{minN}</Typography>
        </Box>
        <Box className={classes.legendItem}>
          <Box className={classes.legendBox} sx={{ backgroundColor: NO_DATA }} />
          <Typography variant="caption">No genomes</Typography>
        </Box>
      </Box>

      <Typography variant="caption" color="textSecondary" component="div">
        {countriesShown} countries with at least {minN} typeable genomes. Hover a country for its figures.
      </Typography>
    </>
  );
};
