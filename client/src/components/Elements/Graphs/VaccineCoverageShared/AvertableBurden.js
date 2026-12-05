import { Box, MenuItem, Select, Typography } from '@mui/material';
import { useMemo } from 'react';
import { avertableBurden, formatPercentCI } from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';

/**
 * Vaccine effectiveness scenarios. There is no agreed VE against resistant
 * infection for either product, so we do not pick one: the user chooses, and
 * 100% is labelled as the ceiling rather than an estimate.
 */
export const VE_OPTIONS = [
  { value: 1, label: '100% — upper bound' },
  { value: 0.8, label: '80%' },
  { value: 0.6, label: '60%' },
  { value: 0.4, label: '40%' },
];

/**
 * Avertable resistant burden: coverage x resistance burden.
 *
 * Coverage says what share of organisms a vaccine matches. It does not say
 * what the vaccine is worth, because the resistant infections may sit mostly
 * outside the product. The number that enters a cost-effectiveness model is
 * the share of *resistant* infections carried by vaccine types, times vaccine
 * effectiveness.
 */
export const AvertableBurden = ({
  items,
  isTypeable,
  isCovered,
  burdens,
  burdenKey,
  onBurdenChange,
  effectiveness,
  onEffectivenessChange,
  formulationLabel,
  classes,
}) => {
  const burden = burdens.find(option => option.key === burdenKey) ?? burdens[0];

  const result = useMemo(
    () => avertableBurden(items, isTypeable, isCovered, burden.isResistant, effectiveness),
    [items, isTypeable, isCovered, burden, effectiveness],
  );

  const overallCoverage = result.typeable ? (result.resistantCovered / result.typeable) * 100 : 0;

  return (
    <>
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Avertable resistant burden
        </Typography>
        <CitationTooltip
          reference="serotypeReplacement"
          extra="Coverage alone does not value a vaccine. This is the share of resistant infections carried by vaccine types, multiplied by an assumed vaccine effectiveness. Effectiveness against resistant infection is not established for these products, so the scenario is yours to choose and 100% is a ceiling, not an estimate."
        />
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'flex-end', paddingBottom: '8px' }}>
        <Box sx={{ minWidth: '220px' }}>
          <Typography variant="caption" className={classes.panelLabel} component="div">
            Resistance measured as
          </Typography>
          <Select
            value={burden.key}
            onChange={event => onBurdenChange(event.target.value)}
            size="small"
            sx={{ fontSize: '13px', minWidth: '220px' }}
          >
            {burdens.map(option => (
              <MenuItem key={option.key} value={option.key}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </Box>
        <Box sx={{ minWidth: '180px' }}>
          <Typography variant="caption" className={classes.panelLabel} component="div">
            Assumed vaccine effectiveness
          </Typography>
          <Select
            value={effectiveness}
            onChange={event => onEffectivenessChange(Number(event.target.value))}
            size="small"
            sx={{ fontSize: '13px', minWidth: '180px' }}
          >
            {VE_OPTIONS.map(option => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </Box>
      </Box>

      {result.resistant === 0 ? (
        <Box className={classes.noSelection}>
          <Typography variant="body2" color="textSecondary">
            No genomes match “{burden.label}” under the current filters.
          </Typography>
        </Box>
      ) : (
        <>
          <Box className={classes.headlineRow}>
            <Box className={classes.headlineCard} sx={{ borderLeft: '4px solid #b71c1c' }}>
              <Typography variant="caption" fontWeight={600} component="div">
                Resistant burden
              </Typography>
              <Typography className={classes.headlineValue}>{result.resistant.toLocaleString()}</Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                genomes matching {burden.label.toLowerCase()}
              </Typography>
            </Box>

            <Box className={classes.headlineCard} sx={{ borderLeft: '4px solid #1565c0' }}>
              <Typography variant="caption" fontWeight={600} component="div">
                Of that burden, vaccine-type
              </Typography>
              <Typography className={classes.headlineValue}>{result.vaccineTypeShare.toFixed(1)}%</Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                95% CI {result.vaccineTypeShareCI.lower.toFixed(1)}–{result.vaccineTypeShareCI.upper.toFixed(1)}
              </Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                {result.resistantCovered.toLocaleString()} of {result.resistant.toLocaleString()}
              </Typography>
            </Box>

            <Box className={classes.headlineCard} sx={{ borderLeft: '4px solid #2e7d32' }}>
              <Typography variant="caption" fontWeight={600} component="div">
                Averted at {(effectiveness * 100).toFixed(0)}% effectiveness
              </Typography>
              <Typography className={classes.headlineValue}>{result.avertedOfResistant.toFixed(1)}%</Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                of the resistant burden
              </Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                {Math.round(result.resistantCovered * effectiveness).toLocaleString()} genomes
              </Typography>
            </Box>

            <Box className={classes.headlineCard} sx={{ borderLeft: '4px solid #ef6c00' }}>
              <Typography variant="caption" fontWeight={600} component="div">
                Residual burden
              </Typography>
              <Typography className={classes.headlineValue}>
                {Math.round(result.residualResistant).toLocaleString()}
              </Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                resistant infections still to treat
              </Typography>
            </Box>
          </Box>

          <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingTop: '8px' }}>
            {formulationLabel} would remove {result.avertedOfResistant.toFixed(1)}% of the{' '}
            {burden.label.toLowerCase()} burden at {(effectiveness * 100).toFixed(0)}% effectiveness, which is{' '}
            {result.avertedOfAll.toFixed(1)}% of all typeable genomes. Vaccine types carry{' '}
            {formatPercentCI(result.vaccineTypeShare, result.vaccineTypeShareCI)} of the resistant burden while making
            up {overallCoverage.toFixed(1)}% of every typeable genome — the gap between those two numbers is whether
            the product is aimed at the resistant population or away from it.
          </Typography>
        </>
      )}
    </>
  );
};
