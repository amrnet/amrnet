import { Box, Card, CardContent, Divider, MenuItem, Select, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppSelector } from '../../../../stores/hooks';
import { statKeysKP } from '../../../../util/drugClassesRules';
import {
  KLEB_BY_KEY,
  KLEB_FORMULATIONS,
  KLEB_K_FORMULATIONS,
  coverageOf,
  formatPercentCI,
  isTypeableKLocus,
  isTypeableOType,
  normalizeKLocus,
  oSerogroupsOf,
  resistanceIn,
  wilsonCI,
} from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';
import {
  AvertableBurden,
  CoverageByGroup,
  CoverageMap,
  ValencyCurve,
} from '../VaccineCoverageShared';
import { PlottingOptionsHeader } from '../../Shared/PlottingOptionsHeader';
import { PlottingOptionsPanel } from '../../Shared/PlottingOptionsPanel';
import { SelectCountry } from '../../SelectCountry';
import { useStyles } from './KOVaccineCoverageGraphMUI';

const TOP_N_TARGETS = 20;
const MIN_YEAR_COUNT = 20;
const COVERED_COLOUR = '#1565c0';
const NOT_COVERED_COLOUR = '#bdbdbd';

const TARGET_FIELDS = [
  { value: 'O_type', label: 'O type' },
  { value: 'O_locus', label: 'O locus' },
  { value: 'K_locus', label: 'K locus' },
];

/** Resistance rules we care about for the "resistant subset" question. */
const RESISTANCE_SUBSETS = [
  { key: 'all', label: 'All genomes', rule: null },
  { key: 'Carbapenems', label: 'Carbapenem-resistant only', rule: 'Carbapenems' },
  { key: 'ESBL', label: 'ESBL only', rule: 'ESBL' },
  { key: 'Ciprofloxacin R', label: 'Ciprofloxacin-resistant only', rule: 'Ciprofloxacin R' },
];

const RULE_BY_NAME = Object.fromEntries(statKeysKP.map(rule => [rule.name, rule]));

/**
 * Apply one statKeysKP rule to a genome. Columns may be a single field or a
 * list; `every: true` means every column must be positive, otherwise any one
 * is enough. A column is positive when it differs from the rule's `key`
 * sentinel (normally '-', meaning "no determinant found").
 */
function matchesRule(item, rule) {
  if (!rule) return true;
  const columns = Array.isArray(rule.column) ? rule.column : [rule.column];
  const positives = columns.map(column => item[column] !== undefined && item[column] !== rule.key);
  return rule.every ? positives.every(Boolean) : positives.some(Boolean);
}

export const KOVaccineCoverageGraph = ({ showFilter, setShowFilter, filterButtonRef }) => {
  const classes = useStyles();
  const [targetField, setTargetField] = useState('O_type');
  const [formulationKey, setFormulationKey] = useState('kleb4v');
  const [subsetKey, setSubsetKey] = useState('all');
  const [burdenKey, setBurdenKey] = useState('Carbapenems');
  const [effectiveness, setEffectiveness] = useState(1);
  const [antigen, setAntigen] = useState('O');

  const organism = useAppSelector(state => state.dashboard.organism);
  const canGetData = useAppSelector(state => state.dashboard.canGetData);
  const rawDataAll = useAppSelector(state => state.graph.rawOrganismData);
  const actualCountry = useAppSelector(state => state.dashboard.actualCountry);
  const actualRegion = useAppSelector(state => state.dashboard.actualRegion);
  const economicRegions = useAppSelector(state => state.dashboard.economicRegions);

  const formulation = KLEB_BY_KEY[formulationKey] ?? KLEB_FORMULATIONS[0];
  const subset = RESISTANCE_SUBSETS.find(s => s.key === subsetKey) ?? RESISTANCE_SUBSETS[0];

  // Country / region, then the resistance subset.
  const rawData = useMemo(() => {
    if (!Array.isArray(rawDataAll) || rawDataAll.length === 0) return [];
    let rows = rawDataAll;
    if (actualCountry && actualCountry !== 'All') {
      rows = rows.filter(item => item.COUNTRY_ONLY === actualCountry);
    } else if (actualRegion && actualRegion !== 'All') {
      const inRegion = new Set(economicRegions?.[actualRegion] ?? []);
      rows = rows.filter(item => inRegion.has(item.COUNTRY_ONLY));
    }
    const rule = subset.rule ? RULE_BY_NAME[subset.rule] : null;
    return rule ? rows.filter(item => matchesRule(item, rule)) : rows;
  }, [rawDataAll, actualCountry, actualRegion, economicRegions, subset]);

  const covers = useMemo(() => {
    const groups = new Set(formulation.serogroups);
    return item => oSerogroupsOf(item.O_type).some(group => groups.has(group));
  }, [formulation]);

  const typeable = item => isTypeableOType(item.O_type);

  /** Headline coverage for every formulation, under the current filters. */
  const coverageByFormulation = useMemo(() => {
    const results = {};
    KLEB_FORMULATIONS.forEach(f => {
      const groups = new Set(f.serogroups);
      results[f.key] = coverageOf(
        rawData,
        item => oSerogroupsOf(item.O_type).some(group => groups.has(group)),
        typeable,
      );
    });
    return results;
  }, [rawData]);

  /**
   * Capsular (K) coverage. No K vaccine has reached trials, so the only named
   * candidate is the preclinical K1+K2 pair; everything beyond that is read
   * off the valency curve rather than invented as a formulation.
   */
  const kCoverage = useMemo(() => {
    const results = {};
    KLEB_K_FORMULATIONS.forEach(f => {
      const loci = new Set(f.loci);
      results[f.key] = coverageOf(
        rawData,
        item => loci.has(normalizeKLocus(item.K_locus)),
        item => isTypeableKLocus(item.K_locus),
      );
    });
    return results;
  }, [rawData]);

  const burdenOptions = useMemo(
    () =>
      statKeysKP
        .filter(rule => rule.name !== 'Pansusceptible')
        .map(rule => ({
          key: rule.name,
          label: `${rule.name} resistance`,
          isResistant: item => matchesRule(item, rule),
        })),
    [],
  );

  /** Top targets, coloured by whether the selected product covers them. */
  const targetData = useMemo(() => {
    if (rawData.length === 0) return [];
    const counts = {};
    rawData.forEach(item => {
      const value = item[targetField];
      if (value === null || value === undefined || value === '' || value === '-') return;
      counts[value] = (counts[value] || 0) + 1;
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, TOP_N_TARGETS);
    const otherCount = sorted.slice(TOP_N_TARGETS).reduce((sum, [, n]) => sum + n, 0);

    const groups = new Set(formulation.serogroups);
    const rows = top.map(([name, count]) => ({
      name,
      count,
      // Only the O-type field carries vaccine meaning; K loci are shown for
      // context because capsule-based candidates exist but none is in trial.
      covered: targetField === 'O_type' ? oSerogroupsOf(name).some(group => groups.has(group)) : null,
    }));
    if (otherCount > 0) rows.push({ name: 'Other', count: otherCount, covered: null });
    return rows;
  }, [rawData, targetField, formulation]);

  /**
   * Coverage by year. A falling line is the early warning a programme needs:
   * the circulating population is drifting away from the product.
   */
  const coverageOverTime = useMemo(() => {
    if (rawData.length === 0) return [];
    const byYear = {};
    rawData.forEach(item => {
      const year = item.DATE;
      if (year === null || year === undefined || year === '') return;
      if (!typeable(item)) return;
      if (!byYear[year]) byYear[year] = { covered: 0, total: 0 };
      byYear[year].total += 1;
      if (covers(item)) byYear[year].covered += 1;
    });
    return Object.entries(byYear)
      .filter(([, value]) => value.total >= MIN_YEAR_COUNT)
      .map(([year, value]) => {
        const ci = wilsonCI(value.covered, value.total);
        return {
          year: Number(year),
          coverage: Number(((value.covered / value.total) * 100).toFixed(1)),
          lower: Number(ci.lower.toFixed(1)),
          upper: Number(ci.upper.toFixed(1)),
          total: value.total,
        };
      })
      .sort((a, b) => a.year - b.year);
  }, [rawData, covers]);

  /** Vaccine-type versus non-vaccine-type resistance. */
  const vtComparison = useMemo(() => {
    if (rawData.length === 0) return null;
    const vt = [];
    const nvt = [];
    rawData.forEach(item => {
      if (!typeable(item)) return;
      (covers(item) ? vt : nvt).push(item);
    });
    const rules = statKeysKP.filter(rule => rule.name !== 'Pansusceptible');
    return {
      vtCount: vt.length,
      nvtCount: nvt.length,
      rows: rules.map(rule => ({
        label: rule.name,
        // The rule that defines the current subset is 100% in both groups by
        // construction; flag it so the row is not read as a finding.
        definesSubset: subset.rule === rule.name,
        vt: resistanceIn(vt, item => matchesRule(item, rule)),
        nvt: resistanceIn(nvt, item => matchesRule(item, rule)),
      })),
    };
  }, [rawData, covers, subset]);

  if (!canGetData || organism !== 'kpneumo') return null;

  const headlineSubsetNote =
    subset.key === 'all'
      ? 'All genomes passing the current filters.'
      : `Restricted to ${subset.label.replace(' only', '').toLowerCase()} genomes.`;

  return (
    <CardContent className={classes.koVaccineCoverageGraph}>
      {/* ── Headline coverage ───────────────────────────────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          O-antigen coverage of circulating genomes
        </Typography>
        <CitationTooltip
          reference="oNomenclature"
          extra="Coverage is the share of O-typeable genomes whose O serogroup is in the product. Untypeable genomes are excluded from the denominator and reported separately."
        />
      </Box>
      <Typography variant="caption" color="textSecondary" component="div">
        {headlineSubsetNote} Change the product, the resistance subset and the country in the plotting options panel.
      </Typography>

      <Box className={classes.headlineRow}>
        {KLEB_FORMULATIONS.map(f => {
          const result = coverageByFormulation[f.key];
          const previous = f.addedOver ? coverageByFormulation[f.addedOver] : null;
          const gain = previous ? result.percent - previous.percent : null;
          return (
            <Box key={f.key} className={classes.headlineCard} sx={{ borderLeft: `4px solid ${f.colour}` }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Typography variant="caption" fontWeight={600}>
                  {f.label}
                </Typography>
                <CitationTooltip
                  reference={f.citation}
                  extra={`Serogroups: ${f.serogroups.join(', ')}${
                    f.historicNames ? `. Trial antigen names: ${f.historicNames}.` : '.'
                  } ${f.note}`}
                />
              </Box>
              <Typography className={classes.headlineValue}>{result.percent.toFixed(1)}%</Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                95% CI {result.ci.lower.toFixed(1)}–{result.ci.upper.toFixed(1)}
              </Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                {result.covered.toLocaleString()} / {result.typeable.toLocaleString()} typeable
              </Typography>
              {gain !== null && (
                <Typography variant="caption" component="div" sx={{ color: gain > 0 ? '#2e7d32' : '#999' }}>
                  {gain > 0 ? '+' : ''}
                  {gain.toFixed(1)} pts over {KLEB_BY_KEY[f.addedOver].label}
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>

      {coverageByFormulation[formulation.key]?.untypeable > 0 && (
        <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingTop: '8px' }}>
          {coverageByFormulation[formulation.key].untypeable.toLocaleString()} of{' '}
          {coverageByFormulation[formulation.key].total.toLocaleString()} genomes could not be O-typed and are excluded
          from the denominator.{' '}
          <CitationTooltip reference="kaptive" />
        </Typography>
      )}

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Target overview ─────────────────────────────────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Target overview — top {TOP_N_TARGETS}
        </Typography>
        <CitationTooltip
          reference="kaptive"
          extra="K locus, O locus and predicted O type are called by Kaptive v3. Bars are coloured by whether the selected product covers that O type."
        />
        <Box sx={{ marginLeft: 'auto' }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={targetField}
            onChange={(_, value) => value && setTargetField(value)}
          >
            {TARGET_FIELDS.map(field => (
              <ToggleButton key={field.value} value={field.value} sx={{ fontSize: '11px', padding: '2px 8px' }}>
                {field.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      </Box>

      {targetData.length === 0 ? (
        <Box className={classes.noSelection}>
          <Typography variant="body2" color="textSecondary">
            No genomes match the current filters.
          </Typography>
        </Box>
      ) : (
        <Box className={classes.graph}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={targetData} margin={{ top: 8, right: 16, bottom: 72, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" interval={0} angle={-55} textAnchor="end" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} label={{ value: 'Genomes', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <ChartTooltip
                cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload;
                  return (
                    <Box className={classes.chartTooltip}>
                      <Typography variant="caption" fontWeight={600} component="div">
                        {row.name}
                      </Typography>
                      <Typography variant="caption" component="div">
                        {row.count.toLocaleString()} genomes
                      </Typography>
                      {row.covered !== null && (
                        <Typography variant="caption" component="div">
                          {row.covered ? `Covered by ${formulation.label}` : `Not covered by ${formulation.label}`}
                        </Typography>
                      )}
                    </Box>
                  );
                }}
              />
              <Bar dataKey="count" isAnimationActive={false}>
                {targetData.map(row => (
                  <Cell
                    key={row.name}
                    fill={row.covered === null ? '#78909c' : row.covered ? COVERED_COLOUR : NOT_COVERED_COLOUR}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Box>
      )}

      {targetField === 'O_type' && (
        <Box className={classes.legendRow}>
          <Box className={classes.legendItem}>
            <Box className={classes.legendBox} sx={{ backgroundColor: COVERED_COLOUR }} />
            <Typography variant="caption">Covered by {formulation.label}</Typography>
          </Box>
          <Box className={classes.legendItem}>
            <Box className={classes.legendBox} sx={{ backgroundColor: NOT_COVERED_COLOUR }} />
            <Typography variant="caption">Not covered</Typography>
          </Box>
        </Box>
      )}

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Coverage over time ──────────────────────────────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          {formulation.label} coverage over time
        </Typography>
        <CitationTooltip
          reference="serotypeReplacement"
          extra={`Coverage per year with its 95% confidence band. Years with fewer than ${MIN_YEAR_COUNT} typeable genomes are omitted. A downward trend means the circulating population is drifting away from the product.`}
        />
      </Box>

      {coverageOverTime.length < 2 ? (
        <Box className={classes.noSelection}>
          <Typography variant="body2" color="textSecondary">
            Not enough years with ≥{MIN_YEAR_COUNT} typeable genomes to plot a trend.
          </Typography>
        </Box>
      ) : (
        <Box className={classes.tallGraph}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={coverageOverTime} margin={{ top: 8, right: 16, bottom: 24, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
              <ChartTooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload;
                  return (
                    <Box className={classes.chartTooltip}>
                      <Typography variant="caption" fontWeight={600} component="div">
                        {label}
                      </Typography>
                      <Typography variant="caption" component="div">
                        Coverage {row.coverage}% (95% CI {row.lower}–{row.upper})
                      </Typography>
                      <Typography variant="caption" component="div">
                        {row.total.toLocaleString()} typeable genomes
                      </Typography>
                    </Box>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line
                type="monotone"
                dataKey="lower"
                name="95% CI"
                stroke="#b0bec5"
                strokeDasharray="4 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="upper"
                name="95% CI (upper)"
                stroke="#b0bec5"
                strokeDasharray="4 4"
                dot={false}
                legendType="none"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="coverage"
                name={`${formulation.label} coverage`}
                stroke={formulation.colour}
                strokeWidth={2}
                dot={{ r: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </Box>
      )}

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Capsular (K) coverage ───────────────────────────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Capsular (K) coverage
        </Typography>
        <CitationTooltip
          reference="klebCapsuleK1K2"
          extra="No capsular K. pneumoniae vaccine has reached clinical trials, so there is no licensed composition to report. The one candidate with published challenge data is shown; for anything beyond it, read the valency curve below. Note that our K_locus field carries Kaptive's best-matching locus for every genome with no confidence filter applied, so the K denominator is every genome, unlike the O denominator which excludes untypeable calls."
        />
      </Box>

      <Box className={classes.headlineRow}>
        {KLEB_K_FORMULATIONS.map(f => {
          const result = kCoverage[f.key];
          return (
            <Box key={f.key} className={classes.headlineCard} sx={{ borderLeft: `4px solid ${f.colour}` }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Typography variant="caption" fontWeight={600}>
                  {f.label}
                </Typography>
                <CitationTooltip reference={f.citation} extra={`K loci: ${f.loci.join(', ')}. ${f.note}`} />
              </Box>
              <Typography className={classes.headlineValue}>{result.percent.toFixed(1)}%</Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                95% CI {result.ci.lower.toFixed(1)}–{result.ci.upper.toFixed(1)}
              </Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                {result.covered.toLocaleString()} / {result.typeable.toLocaleString()} K-typeable
              </Typography>
            </Box>
          );
        })}
        <Box className={classes.headlineCard} sx={{ borderLeft: '4px solid #78909c' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Typography variant="caption" fontWeight={600}>
              Why K coverage is harder
            </Typography>
            <CitationTooltip reference="klebCapsuleValency" />
          </Box>
          <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingTop: '4px' }}>
            Around 80 capsular serotypes are known, against roughly a dozen O serogroups, so a K vaccine needs far more
            valents to reach the same coverage. The valency curve further down shows how many.
          </Typography>
        </Box>
      </Box>

      <Divider sx={{ marginTop: '16px' }} />

      {/* The shared blocks run in the same order here as in
          SerotypeVaccineCoverageGraph — coverage map, coverage by group,
          avertable burden, then the valency curve — so a reader who knows one
          organism's panel finds the same figure in the same place in the
          other. Keep the two in step when adding a block. */}

      {/* ── Coverage by country, region and income ──────────────────────── */}
      <CoverageMap
        items={rawData}
        countryOf={item => item.COUNTRY_ONLY}
        isTypeable={typeable}
        isCovered={covers}
        formulationLabel={formulation.label}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      <CoverageByGroup
        items={rawData}
        countryOf={item => item.COUNTRY_ONLY}
        isTypeable={typeable}
        isCovered={covers}
        formulationLabel={formulation.label}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Avertable resistant burden ──────────────────────────────────── */}
      <AvertableBurden
        items={rawData}
        isTypeable={typeable}
        isCovered={covers}
        burdens={burdenOptions}
        burdenKey={burdenKey}
        onBurdenChange={setBurdenKey}
        effectiveness={effectiveness}
        onEffectivenessChange={setEffectiveness}
        formulationLabel={formulation.label}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Valency curve, O or K ───────────────────────────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Valency curve
        </Typography>
        <Box sx={{ marginLeft: 'auto' }}>
          <ToggleButtonGroup size="small" exclusive value={antigen} onChange={(_, value) => value && setAntigen(value)}>
            <ToggleButton value="O" sx={{ fontSize: '11px', padding: '2px 8px' }}>
              O antigen
            </ToggleButton>
            <ToggleButton value="K" sx={{ fontSize: '11px', padding: '2px 8px' }}>
              K capsule
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>
      </Box>

      <ValencyCurve
        items={rawData}
        maxValency={antigen === 'K' ? 25 : 14}
        targetOf={
          antigen === 'K'
            ? item => normalizeKLocus(item.K_locus)
            : item => (isTypeableOType(item.O_type) ? item.O_type : null)
        }
        targetLabel={antigen === 'K' ? 'K loci' : 'O types'}
        comparison={
          antigen === 'K'
            ? { label: 'K1 + K2', percent: kCoverage.k1k2?.percent ?? 0, colour: '#e65c00' }
            : {
                label: formulation.label,
                percent: coverageByFormulation[formulation.key]?.percent ?? 0,
                colour: formulation.colour,
              }
        }
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Vaccine-type vs non-vaccine-type resistance ─────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Resistance in covered versus not-covered genomes
        </Typography>
        <CitationTooltip
          reference="serotypeReplacement"
          extra="If the not-covered group carries more resistance, an O-antigen vaccine would remove the more susceptible genomes first and leave a more resistant residual population."
        />
      </Box>

      {vtComparison && (
        <>
          <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingBottom: '8px' }}>
            {formulation.label}: {vtComparison.vtCount.toLocaleString()} covered and{' '}
            {vtComparison.nvtCount.toLocaleString()} not-covered genomes.
          </Typography>
          <Box className={classes.tableHeaderRow}>
            <Box className={classes.rowLabel}>
              <Typography variant="caption" fontWeight={600}>
                Drug or mechanism
              </Typography>
            </Box>
            <Box className={classes.rowCell}>
              <Typography variant="caption" fontWeight={600}>
                Covered
              </Typography>
            </Box>
            <Box className={classes.rowCell}>
              <Typography variant="caption" fontWeight={600}>
                Not covered
              </Typography>
            </Box>
            <Box className={classes.rowCell}>
              <Typography variant="caption" fontWeight={600}>
                Difference
              </Typography>
            </Box>
          </Box>
          {vtComparison.rows.map(row => {
            const difference = row.nvt.percent - row.vt.percent;
            const separated =
              row.vt.total > 0 &&
              row.nvt.total > 0 &&
              (row.vt.ci.upper < row.nvt.ci.lower || row.nvt.ci.upper < row.vt.ci.lower);
            return (
              <Box key={row.label} className={classes.tableRow}>
                <Box className={classes.rowLabel}>
                  <Typography variant="caption" noWrap sx={{ color: row.definesSubset ? '#999' : 'inherit' }}>
                    {row.label}
                    {row.definesSubset ? ' (defines this subset)' : ''}
                  </Typography>
                </Box>
                <Box className={classes.rowCell}>
                  <Typography variant="caption">{formatPercentCI(row.vt.percent, row.vt.ci)}</Typography>
                </Box>
                <Box className={classes.rowCell}>
                  <Typography variant="caption">{formatPercentCI(row.nvt.percent, row.nvt.ci)}</Typography>
                </Box>
                <Box className={classes.rowCell}>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: separated && !row.definesSubset ? 700 : 400,
                      color: row.definesSubset
                        ? '#999'
                        : difference > 0
                          ? '#b71c1c'
                          : difference < 0
                            ? '#2e7d32'
                            : '#666',
                    }}
                  >
                    {difference > 0 ? '+' : ''}
                    {difference.toFixed(1)} pts{separated && !row.definesSubset ? ' *' : ''}
                  </Typography>
                </Box>
              </Box>
            );
          })}
          <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingTop: '6px' }}>
            A positive difference means the not-covered genomes are the more resistant group. * marks rows whose 95%
            confidence intervals do not overlap.
          </Typography>
        </>
      )}

      <PlottingOptionsPanel show={showFilter} className={classes.floatingFilter} anchorRef={filterButtonRef}>
        <Card elevation={3}>
          <CardContent>
            <PlottingOptionsHeader onClose={() => setShowFilter && setShowFilter(false)} className={classes.titleWrapper} />
            <SelectCountry />
            <Box className={classes.panelSelectWrapper}>
              <Typography variant="caption" className={classes.panelLabel}>
                Vaccine candidate
              </Typography>
              <Select
                value={formulationKey}
                onChange={e => setFormulationKey(e.target.value)}
                size="small"
                fullWidth
                sx={{ fontSize: '13px' }}
              >
                {KLEB_FORMULATIONS.map(f => (
                  <MenuItem key={f.key} value={f.key}>
                    {f.label}
                  </MenuItem>
                ))}
              </Select>
            </Box>
            <Box className={classes.panelSelectWrapper}>
              <Typography variant="caption" className={classes.panelLabel}>
                Restrict to
              </Typography>
              <Select
                value={subsetKey}
                onChange={e => setSubsetKey(e.target.value)}
                size="small"
                fullWidth
                sx={{ fontSize: '13px' }}
              >
                {RESISTANCE_SUBSETS.map(s => (
                  <MenuItem key={s.key} value={s.key}>
                    {s.label}
                  </MenuItem>
                ))}
              </Select>
            </Box>
          </CardContent>
        </Card>
      </PlottingOptionsPanel>
    </CardContent>
  );
};
