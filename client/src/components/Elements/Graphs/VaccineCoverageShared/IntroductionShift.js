import { Box, Typography } from '@mui/material';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { countryContext } from '../../../../util/countryVaccineContext';
import { normalizeSerotype, wilsonCI } from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';

const TOP_SEROTYPES = 12;
const MIN_PERIOD_N = 30;

const PRE_COLOUR = '#90a4ae';
const POST_COLOUR = '#1565c0';

/**
 * Serotype mix before and after PCV introduction, aligned on each country's
 * own introduction year.
 *
 * Calendar time is the wrong axis for measuring replacement, because countries
 * introduced PCV between 2000 and 2021. Aligning every genome on its own
 * country's introduction year is what turns a time series into evidence of
 * replacement.
 *
 * Only countries with a known introduction year AND enough genomes on both
 * sides of it contribute, so the comparison is within-country rather than a
 * comparison of different countries before and after.
 */
export const IntroductionShift = ({ items, countryOf, yearOf, formulation, classes }) => {
  const analysis = useMemo(() => {
    // Keep only countries that can support a before/after comparison.
    const byCountry = {};
    items.forEach(item => {
      const context = countryContext(countryOf(item));
      if (!context?.pcvIntroYear || context.pcvIntroBeforeRegister) return;
      const year = Number(yearOf(item));
      if (!Number.isFinite(year)) return;
      const serotype = normalizeSerotype(item.Serotype);
      if (!serotype || serotype === '-' || /^unknown/i.test(serotype)) return;

      const bucket = (byCountry[context.iso3] ??= { context, pre: [], post: [] });
      (year < context.pcvIntroYear ? bucket.pre : bucket.post).push(serotype);
    });

    const usable = Object.values(byCountry).filter(
      bucket => bucket.pre.length >= MIN_PERIOD_N && bucket.post.length >= MIN_PERIOD_N,
    );
    if (usable.length === 0) return null;

    const pre = usable.flatMap(bucket => bucket.pre);
    const post = usable.flatMap(bucket => bucket.post);

    const share = (list, predicate) => {
      const hits = list.filter(predicate).length;
      return { count: hits, total: list.length, percent: (hits / list.length) * 100, ci: wilsonCI(hits, list.length) };
    };

    const vaccineSet = new Set(formulation.serotypes);
    const vtPre = share(pre, serotype => vaccineSet.has(serotype));
    const vtPost = share(post, serotype => vaccineSet.has(serotype));

    // Per-serotype shift, ranked by how much the serotype moved.
    const counts = {};
    pre.forEach(serotype => ((counts[serotype] ??= { pre: 0, post: 0 }).pre += 1));
    post.forEach(serotype => ((counts[serotype] ??= { pre: 0, post: 0 }).post += 1));
    const rows = Object.entries(counts)
      .map(([serotype, value]) => {
        const prePercent = (value.pre / pre.length) * 100;
        const postPercent = (value.post / post.length) * 100;
        return {
          serotype,
          pre: Number(prePercent.toFixed(2)),
          post: Number(postPercent.toFixed(2)),
          shift: Number((postPercent - prePercent).toFixed(2)),
          vaccineType: vaccineSet.has(serotype),
        };
      })
      .sort((a, b) => Math.abs(b.shift) - Math.abs(a.shift))
      .slice(0, TOP_SEROTYPES)
      .sort((a, b) => b.shift - a.shift);

      return {
        countries: usable.map(bucket => bucket.context).sort((a, b) => a.name.localeCompare(b.name)),
        preN: pre.length,
        postN: post.length,
        vtPre,
        vtPost,
        rows,
      };
  }, [items, countryOf, yearOf, formulation]);

  if (!analysis) {
    return (
      <>
        <Box className={classes.sectionTitle}>
          <Typography variant="body2" fontWeight={600}>
            Serotype mix before and after PCV introduction
          </Typography>
          <CitationTooltip reference="whoPcvIntroduction" />
        </Box>
        <Box className={classes.noSelection}>
          <Typography variant="body2" color="textSecondary">
            No country under the current filters has at least {MIN_PERIOD_N} genomes both before and after its own PCV
            introduction year.
          </Typography>
        </Box>
      </>
    );
  }

  const vtChange = analysis.vtPost.percent - analysis.vtPre.percent;
  const separated =
    analysis.vtPre.ci.upper < analysis.vtPost.ci.lower || analysis.vtPost.ci.upper < analysis.vtPre.ci.lower;

  return (
    <>
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Serotype mix before and after PCV introduction
        </Typography>
        <CitationTooltip
          reference="whoPcvIntroduction"
          extra={`Each genome is placed before or after its OWN country's PCV introduction year, so countries that introduced in different calendar years can be pooled. Only countries with at least ${MIN_PERIOD_N} genomes on both sides contribute.`}
        />
      </Box>

      <Box className={classes.headlineRow}>
        <Box className={classes.headlineCard} sx={{ borderLeft: `4px solid ${PRE_COLOUR}` }}>
          <Typography variant="caption" fontWeight={600} component="div">
            {formulation.label} types before
          </Typography>
          <Typography className={classes.headlineValue}>{analysis.vtPre.percent.toFixed(1)}%</Typography>
          <Typography variant="caption" color="textSecondary" component="div">
            95% CI {analysis.vtPre.ci.lower.toFixed(1)}–{analysis.vtPre.ci.upper.toFixed(1)}
          </Typography>
          <Typography variant="caption" color="textSecondary" component="div">
            {analysis.preN.toLocaleString()} genomes
          </Typography>
        </Box>
        <Box className={classes.headlineCard} sx={{ borderLeft: `4px solid ${POST_COLOUR}` }}>
          <Typography variant="caption" fontWeight={600} component="div">
            {formulation.label} types after
          </Typography>
          <Typography className={classes.headlineValue}>{analysis.vtPost.percent.toFixed(1)}%</Typography>
          <Typography variant="caption" color="textSecondary" component="div">
            95% CI {analysis.vtPost.ci.lower.toFixed(1)}–{analysis.vtPost.ci.upper.toFixed(1)}
          </Typography>
          <Typography variant="caption" color="textSecondary" component="div">
            {analysis.postN.toLocaleString()} genomes
          </Typography>
        </Box>
        <Box
          className={classes.headlineCard}
          sx={{ borderLeft: `4px solid ${vtChange < 0 ? '#2e7d32' : '#b71c1c'}` }}
        >
          <Typography variant="caption" fontWeight={600} component="div">
            Change
          </Typography>
          <Typography className={classes.headlineValue} sx={{ color: vtChange < 0 ? '#2e7d32' : '#b71c1c' }}>
            {vtChange > 0 ? '+' : ''}
            {vtChange.toFixed(1)} pts
          </Typography>
          <Typography variant="caption" color="textSecondary" component="div">
            {separated ? 'Confidence intervals do not overlap' : 'Confidence intervals overlap'}
          </Typography>
          <Typography variant="caption" color="textSecondary" component="div">
            {analysis.countries.length} countries
          </Typography>
        </Box>
      </Box>

      <Box className={classes.graph}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={analysis.rows} margin={{ top: 8, right: 16, bottom: 64, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="serotype" interval={0} angle={-45} textAnchor="end" tick={{ fontSize: 10 }} />
            <YAxis unit="%" tick={{ fontSize: 11 }} />
            <ChartTooltip
              cursor={{ fill: 'rgba(0,0,0,0.04)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload;
                return (
                  <Box className={classes.chartTooltip}>
                    <Typography variant="caption" fontWeight={600} component="div">
                      Serotype {row.serotype} {row.vaccineType ? `· in ${formulation.label}` : '· non-vaccine type'}
                    </Typography>
                    <Typography variant="caption" component="div">
                      Before {row.pre}% → after {row.post}%
                    </Typography>
                    <Typography variant="caption" component="div">
                      {row.shift > 0 ? '+' : ''}
                      {row.shift} pts
                    </Typography>
                  </Box>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="pre" name="Before introduction" fill={PRE_COLOUR} isAnimationActive={false} />
            <Bar dataKey="post" name="After introduction" fill={POST_COLOUR} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </Box>

      <Typography variant="caption" color="textSecondary" component="div">
        Countries contributing: {analysis.countries.map(c => `${c.name} (${c.pcvIntroYear})`).join(', ')}. These are
        sequenced genomes, not incidence: a shift in the mix is evidence of replacement among sequenced isolates, and
        sequencing effort is not random, so read it as a signal to investigate rather than as a population estimate.
      </Typography>
    </>
  );
};
