import { Box, Typography } from '@mui/material';
import { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { topNCoverageCurve } from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';

/**
 * Cumulative coverage against valency, with the marginal gain of each added
 * target.
 *
 * This is the procurement question in one picture: how many valents are worth
 * buying before the curve flattens, and how a real candidate compares with the
 * best possible vaccine of the same valency for this population. A target
 * census cannot answer it.
 */
export const ValencyCurve = ({
  items,
  targetOf,
  maxValency = 25,
  comparison,
  targetLabel,
  classes,
}) => {
  const curve = useMemo(() => topNCoverageCurve(items, targetOf, maxValency), [items, targetOf, maxValency]);

  const plateau = useMemo(() => {
    // The first valency after which each further target adds under one point:
    // where a purchaser stops getting value.
    const index = curve.findIndex((row, i) => i > 0 && row.gain < 1);
    return index > 0 ? curve[index - 1] : null;
  }, [curve]);

  if (curve.length === 0) {
    return (
      <Box className={classes.noSelection}>
        <Typography variant="body2" color="textSecondary">
          No typeable genomes under the current filters.
        </Typography>
      </Box>
    );
  }

  const best = curve[curve.length - 1];

  return (
    <>
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          What each extra valent buys
        </Typography>
        <CitationTooltip
          reference="valencyCurve"
          extra={`${targetLabel} ranked by frequency in the genomes passing the current filters, then added one at a time. The line is cumulative coverage; the bars are the gain from each added target.`}
        />
      </Box>

      <Box className={classes.graph}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={curve} margin={{ top: 8, right: 16, bottom: 64, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="target"
              interval={0}
              angle={-55}
              textAnchor="end"
              tick={{ fontSize: 9 }}
              label={{ value: `${targetLabel}, most common first`, position: 'insideBottom', offset: -52, fontSize: 11 }}
            />
            <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
            <ChartTooltip
              cursor={{ fill: 'rgba(0,0,0,0.04)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload;
                return (
                  <Box className={classes.chartTooltip}>
                    <Typography variant="caption" fontWeight={600} component="div">
                      {row.valency}-valent, adding {row.target}
                    </Typography>
                    <Typography variant="caption" component="div">
                      Cumulative coverage {row.percent}%
                    </Typography>
                    <Typography variant="caption" component="div">
                      This target adds {row.gain} pts ({row.count.toLocaleString()} genomes)
                    </Typography>
                  </Box>
                );
              }}
            />
            <Bar dataKey="gain" fill="#bbdefb" isAnimationActive={false} />
            <Line
              type="monotone"
              dataKey="percent"
              stroke="#1565c0"
              strokeWidth={2}
              dot={{ r: 2 }}
              isAnimationActive={false}
            />
            {comparison && (
              <ReferenceLine
                y={comparison.percent}
                stroke={comparison.colour ?? '#7b1fa2'}
                strokeDasharray="5 4"
                label={{
                  value: `${comparison.label} ${comparison.percent.toFixed(1)}%`,
                  position: 'insideTopRight',
                  fontSize: 10,
                  fill: comparison.colour ?? '#7b1fa2',
                }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </Box>

      <Typography variant="caption" color="textSecondary" component="div">
        {plateau
          ? `The curve flattens at ${plateau.valency} targets (${plateau.percent}%): past that, each further valent adds under one point.`
          : `Every one of the first ${curve.length} targets still adds at least one point.`}{' '}
        A {best.valency}-valent vaccine built from the commonest {targetLabel.toLowerCase()} here would reach{' '}
        {best.percent}%.
        {comparison &&
          ` ${comparison.label} reaches ${comparison.percent.toFixed(1)}%, which the best possible vaccine matches at ${
            curve.find(row => row.percent >= comparison.percent)?.valency ?? '>' + curve.length
          } valents.`}
      </Typography>
    </>
  );
};
