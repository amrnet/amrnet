import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ErrorBar,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { INCOME_GROUPS, INCOME_GROUP_BY_ID, countryContext } from '../../../../util/countryVaccineContext';
import { coverageByGroup } from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';

const MODES = [
  { value: 'income', label: 'Income group' },
  { value: 'region', label: 'World region' },
];

/**
 * Coverage by World Bank income group and by world region.
 *
 * Gavi decides by country, and the serotype mix differs sharply between
 * regions, so a single global coverage figure can hide the fact that a product
 * performs worst exactly where the burden is highest. Error bars are 95%
 * Wilson intervals.
 */
export const CoverageByGroup = ({ items, countryOf, isTypeable, isCovered, minN = 20, formulationLabel, classes }) => {
  const [mode, setMode] = useState('income');

  const data = useMemo(() => {
    const groupOf = item => {
      const context = countryContext(countryOf(item));
      if (!context) return null;
      return mode === 'income' ? context.incomeGroup : context.region;
    };
    const groups = coverageByGroup(items, groupOf, isTypeable, isCovered, minN).filter(group => group.sufficient);

    if (mode === 'income') {
      // Keep income groups in their natural order, poorest first.
      const byId = Object.fromEntries(groups.map(group => [group.key, group]));
      return INCOME_GROUPS.filter(group => byId[group.id]).map(group => ({
        ...byId[group.id],
        label: group.label,
        colour: group.colour,
      }));
    }
    return groups
      .sort((a, b) => b.percent - a.percent)
      .map(group => ({ ...group, label: group.key, colour: '#1565c0' }));
  }, [items, countryOf, isTypeable, isCovered, minN, mode]);

  const chartData = data.map(row => ({
    ...row,
    // Recharts draws the error bar as [below, above] offsets from the value.
    error: [Math.max(0, row.percent - row.ci.lower), Math.max(0, row.ci.upper - row.percent)],
  }));

  const spread =
    data.length > 1
      ? Math.max(...data.map(row => row.percent)) - Math.min(...data.map(row => row.percent))
      : null;

  return (
    <>
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          {formulationLabel} coverage by {mode === 'income' ? 'income group' : 'region'}
        </Typography>
        <CitationTooltip
          reference={mode === 'income' ? 'worldBankIncome' : 'kaptive'}
          extra={`Groups with fewer than ${minN} typeable genomes are omitted. Bars carry 95% Wilson confidence intervals.`}
        />
        <Box sx={{ marginLeft: 'auto' }}>
          <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, value) => value && setMode(value)}>
            {MODES.map(option => (
              <ToggleButton key={option.value} value={option.value} sx={{ fontSize: '11px', padding: '2px 8px' }}>
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      </Box>

      {chartData.length === 0 ? (
        <Box className={classes.noSelection}>
          <Typography variant="body2" color="textSecondary">
            No group reaches {minN} typeable genomes under the current filters.
          </Typography>
        </Box>
      ) : (
        <>
          <Box className={classes.graph}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 72, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" interval={0} angle={-35} textAnchor="end" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <ChartTooltip
                  cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload;
                    return (
                      <Box className={classes.chartTooltip}>
                        <Typography variant="caption" fontWeight={600} component="div">
                          {row.label}
                        </Typography>
                        <Typography variant="caption" component="div">
                          {row.percent}% covered (95% CI {row.ci.lower.toFixed(1)}–{row.ci.upper.toFixed(1)})
                        </Typography>
                        <Typography variant="caption" component="div">
                          {row.covered.toLocaleString()} / {row.typeable.toLocaleString()} typeable genomes
                        </Typography>
                      </Box>
                    );
                  }}
                />
                <Bar dataKey="percent" isAnimationActive={false}>
                  {chartData.map(row => (
                    <Cell key={row.key} fill={row.colour} />
                  ))}
                  <ErrorBar dataKey="error" width={4} strokeWidth={1} stroke="#555" direction="y" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Box>
          {spread !== null && spread >= 5 && (
            <Typography variant="caption" color="textSecondary" component="div">
              Coverage spans {spread.toFixed(1)} percentage points across these groups. A single global figure would
              hide that spread.
            </Typography>
          )}
        </>
      )}
    </>
  );
};
