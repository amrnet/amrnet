import { InfoOutlined } from '@mui/icons-material';
import { Box, Card, CardContent, Divider, MenuItem, Select, Tooltip, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useAppSelector } from '../../../../stores/hooks';
import { drugsSP } from '../../../../util/drugs';
import {
  PCV_BY_KEY,
  PCV_FORMULATIONS,
  coverageOf,
  formatPercentCI,
  normalizeSerotype,
  pcvTierOf,
  resistanceIn,
} from '../../../../util/vaccineCoverage';
import { CitationTooltip } from '../../Shared/CitationTooltip';
import {
  AvertableBurden,
  CoverageByGroup,
  CoverageMap,
  IntroductionShift,
  ValencyCurve,
} from '../VaccineCoverageShared';
import { PlottingOptionsHeader } from '../../Shared/PlottingOptionsHeader';
import { PlottingOptionsPanel } from '../../Shared/PlottingOptionsPanel';
import { SelectCountry } from '../../SelectCountry';
import { useStyles } from './SerotypeVaccineCoverageGraphMUI';

const MIN_SEROTYPE_COUNT = 10;
const MAX_SEROTYPES = 30;
const MDR_THRESHOLD = 3;

function getPrevalenceColor(value) {
  if (value === null || value === undefined) return '#f5f5f5';
  if (value === 0) return '#e8f5e9';
  if (value <= 10) return '#fff9c4';
  if (value <= 30) return '#ffcc80';
  if (value <= 60) return '#ef6c00';
  return '#b71c1c';
}

function getTextColor(value) {
  return value > 30 ? '#fff' : '#333';
}

const isResistantTo = (item, drug) => item[drug] === '1' || item[drug] === 1;

export const SerotypeVaccineCoverageGraph = ({ showFilter, setShowFilter, filterButtonRef }) => {
  const classes = useStyles();
  const [sortBy, setSortBy] = useState('count');
  const [vaccineFilter, setVaccineFilter] = useState('all');
  const [comparisonFormulation, setComparisonFormulation] = useState('pcv13');
  const [burdenKey, setBurdenKey] = useState('MDR');
  const [effectiveness, setEffectiveness] = useState(1);

  const organism = useAppSelector(state => state.dashboard.organism);
  const canGetData = useAppSelector(state => state.dashboard.canGetData);
  const rawDataAll = useAppSelector(state => state.graph.rawOrganismData);
  const actualCountry = useAppSelector(state => state.dashboard.actualCountry);
  const actualRegion = useAppSelector(state => state.dashboard.actualRegion);
  const economicRegions = useAppSelector(state => state.dashboard.economicRegions);

  // Respect the country / region chosen in the floating plotting-options panel.
  const rawData = useMemo(() => {
    if (!Array.isArray(rawDataAll) || rawDataAll.length === 0) return [];
    if (actualCountry && actualCountry !== 'All') {
      return rawDataAll.filter(item => item.COUNTRY_ONLY === actualCountry);
    }
    if (actualRegion && actualRegion !== 'All') {
      const inRegion = new Set(economicRegions?.[actualRegion] ?? []);
      return rawDataAll.filter(item => inRegion.has(item.COUNTRY_ONLY));
    }
    return rawDataAll;
  }, [rawDataAll, actualCountry, actualRegion, economicRegions]);

  const drugs = useMemo(() => drugsSP.filter(d => d !== 'Pansusceptible'), []);

  const isMDR = useMemo(
    () => item => drugs.filter(d => isResistantTo(item, d)).length >= MDR_THRESHOLD,
    [drugs],
  );

  // Shared predicates for the coverage components.
  const isTypeableSerotype = useMemo(
    () => item => {
      const st = normalizeSerotype(item.Serotype);
      return !!st && st !== '-' && !/^unknown/i.test(st) && !/^untypeable/i.test(st);
    },
    [],
  );

  const selectedSet = useMemo(
    () => new Set((PCV_BY_KEY[comparisonFormulation] ?? PCV_BY_KEY.pcv13).serotypes),
    [comparisonFormulation],
  );
  const isCoveredBySelected = useMemo(
    () => item => selectedSet.has(normalizeSerotype(item.Serotype)),
    [selectedSet],
  );

  const burdenOptions = useMemo(
    () => [
      { key: 'MDR', label: `MDR (≥${MDR_THRESHOLD} drug classes)`, isResistant: isMDR },
      ...drugs.map(drug => ({ key: drug, label: `${drug} resistance`, isResistant: item => isResistantTo(item, drug) })),
    ],
    [drugs, isMDR],
  );

  /**
   * Headline coverage per PCV valency, with the incremental gain of moving up
   * one valency. This is the number a policy maker actually needs: what share
   * of circulating disease would this product have covered, and what does the
   * next product buy on top of it.
   */
  const coverageByFormulation = useMemo(() => {
    const typeable = item => {
      const st = normalizeSerotype(item.Serotype);
      return !!st && st !== '-' && !/^unknown/i.test(st) && !/^untypeable/i.test(st);
    };
    const results = {};
    PCV_FORMULATIONS.forEach(formulation => {
      const set = new Set(formulation.serotypes);
      results[formulation.key] = coverageOf(rawData, item => set.has(normalizeSerotype(item.Serotype)), typeable);
    });
    return results;
  }, [rawData]);

  /**
   * Vaccine-type versus non-vaccine-type resistance for the selected
   * formulation. If non-vaccine types carry more resistance, the vaccine
   * removes the susceptible fraction and the surviving population is more
   * resistant — the serotype-replacement question, which vaccines.watch
   * does not answer.
   */
  const vtComparison = useMemo(() => {
    const formulation = PCV_BY_KEY[comparisonFormulation];
    if (!formulation || rawData.length === 0) return null;
    const set = new Set(formulation.serotypes);
    const vt = [];
    const nvt = [];
    rawData.forEach(item => {
      const st = normalizeSerotype(item.Serotype);
      if (!st || st === '-' || /^unknown/i.test(st)) return;
      (set.has(st) ? vt : nvt).push(item);
    });
    return {
      formulation,
      rows: [
        ...drugs.map(drug => ({
          label: drug,
          vt: resistanceIn(vt, item => isResistantTo(item, drug)),
          nvt: resistanceIn(nvt, item => isResistantTo(item, drug)),
        })),
        { label: `MDR (≥${MDR_THRESHOLD} classes)`, vt: resistanceIn(vt, isMDR), nvt: resistanceIn(nvt, isMDR), isMDR: true },
      ],
      vtCount: vt.length,
      nvtCount: nvt.length,
    };
  }, [rawData, comparisonFormulation, drugs, isMDR]);

  // The serotype × resistance matrix.
  const { serotypes, serotypeData, drugTotals } = useMemo(() => {
    if (rawData.length === 0 || organism !== 'strepneumo') {
      return { serotypes: [], serotypeData: {}, drugTotals: { count: 0, mdrCount: 0, drugs: {} } };
    }

    // Group on the NORMALISED serotype. The raw field is inconsistently
    // zero-padded ("04" and "4", "06B" and "6B" are the same serotype), and
    // grouping on it split one serotype across two rows and two counts. Every
    // other plot in this panel already works on the normalised value.
    const bySerotype = {};
    rawData.forEach(item => {
      const st = normalizeSerotype(item.Serotype) || 'Unknown';
      if (!bySerotype[st]) bySerotype[st] = [];
      bySerotype[st].push(item);
    });

    const activeSet = PCV_BY_KEY[vaccineFilter] ? new Set(PCV_BY_KEY[vaccineFilter].serotypes) : null;

    const data = {};
    Object.entries(bySerotype).forEach(([st, items]) => {
      if (items.length < MIN_SEROTYPE_COUNT) return;
      if (activeSet && !activeSet.has(st)) return;
      if (vaccineFilter === 'non-vaccine' && new Set(PCV_BY_KEY.pcv20.serotypes).has(st)) return;

      data[st] = { count: items.length, drugs: {} };
      drugs.forEach(drug => {
        const resistant = items.filter(x => isResistantTo(x, drug)).length;
        data[st].drugs[drug] = {
          count: resistant,
          prevalence: Number(((resistant / items.length) * 100).toFixed(1)),
        };
      });
      const mdrCount = items.filter(isMDR).length;
      data[st].mdrCount = mdrCount;
      data[st].mdr = Number(((mdrCount / items.length) * 100).toFixed(1));
    });

    // "Others" aggregate row whenever a specific formulation is selected.
    if (activeSet) {
      const otherItems = rawData.filter(item => !activeSet.has(normalizeSerotype(item.Serotype)));
      if (otherItems.length > 0) {
        const otherDrugs = {};
        drugs.forEach(drug => {
          const resistant = otherItems.filter(x => isResistantTo(x, drug)).length;
          otherDrugs[drug] = {
            count: resistant,
            prevalence: Number(((resistant / otherItems.length) * 100).toFixed(1)),
          };
        });
        const otherMdrCount = otherItems.filter(isMDR).length;
        data['__OTHERS__'] = {
          count: otherItems.length,
          drugs: otherDrugs,
          mdrCount: otherMdrCount,
          mdr: Number(((otherMdrCount / otherItems.length) * 100).toFixed(1)),
          isOthers: true,
        };
      }
    }

    const sorted = Object.keys(data).filter(k => k !== '__OTHERS__');
    if (sortBy === 'count') {
      sorted.sort((a, b) => data[b].count - data[a].count);
    } else if (sortBy === 'resistance') {
      sorted.sort((a, b) => {
        const avg = k => drugs.reduce((s, d) => s + (data[k].drugs[d]?.prevalence || 0), 0) / drugs.length;
        return avg(b) - avg(a);
      });
    } else if (sortBy === 'mdr') {
      sorted.sort((a, b) => data[b].mdr - data[a].mdr);
    } else {
      sorted.sort((a, b) => a.localeCompare(b));
    }

    const finalList = sorted.slice(0, MAX_SEROTYPES);
    if (data['__OTHERS__']) finalList.push('__OTHERS__');

    // Column totals for the foot of the matrix. Every cell above is a
    // prevalence *within* one serotype, so nothing in the grid tells you how
    // many resistant genomes a drug actually has — that is what this row is
    // for. Summed over the rows plotted, not over the whole dataset: a
    // serotype below MIN_SEROTYPE_COUNT, or past MAX_SEROTYPES, has no row, so
    // counting it here would give a total the reader cannot find on screen.
    const totals = { count: 0, mdrCount: 0, drugs: {} };
    drugs.forEach(drug => {
      totals.drugs[drug] = 0;
    });
    finalList.forEach(st => {
      const row = data[st];
      if (!row) return;
      totals.count += row.count;
      totals.mdrCount += row.mdrCount ?? 0;
      drugs.forEach(drug => {
        totals.drugs[drug] += row.drugs[drug]?.count ?? 0;
      });
    });

    return { serotypes: finalList, serotypeData: data, drugTotals: totals };
  }, [rawData, organism, drugs, sortBy, vaccineFilter, isMDR]);

  if (!canGetData || organism !== 'strepneumo') return null;

  const selectedComparison = vtComparison?.formulation;

  return (
    <CardContent className={classes.serotypeResistanceGraph}>
      {/* ── Headline coverage, per valency ─────────────────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Coverage of circulating serotypes, by vaccine
        </Typography>
        <CitationTooltip
          reference="pcvWho"
          extra="Share of typeable genomes passing the current filters whose serotype is in each product. Brackets are the 95% Wilson confidence interval."
        />
      </Box>

      <Box className={classes.headlineRow}>
        {PCV_FORMULATIONS.map(formulation => {
          const result = coverageByFormulation[formulation.key];
          const previous = formulation.addedOver ? coverageByFormulation[formulation.addedOver] : null;
          const gain = previous ? result.percent - previous.percent : null;
          return (
            <Box
              key={formulation.key}
              className={classes.headlineCard}
              sx={{ borderLeft: `4px solid ${formulation.colour}` }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Typography variant="caption" fontWeight={600}>
                  {formulation.label}
                </Typography>
                <CitationTooltip
                  reference={formulation.citation}
                  extra={`Serotypes: ${formulation.serotypes.join(', ')}`}
                />
              </Box>
              <Typography className={classes.headlineValue}>{result.percent.toFixed(1)}%</Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                95% CI {result.ci.lower.toFixed(1)}–{result.ci.upper.toFixed(1)}
              </Typography>
              <Typography variant="caption" color="textSecondary" component="div">
                {result.covered.toLocaleString()} / {result.typeable.toLocaleString()} genomes
              </Typography>
              {gain !== null && (
                <Typography variant="caption" component="div" sx={{ color: gain > 0 ? '#2e7d32' : '#999' }}>
                  {gain > 0 ? '+' : ''}
                  {gain.toFixed(1)} pts over {PCV_BY_KEY[formulation.addedOver].label}
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>

      <Divider sx={{ marginTop: '16px' }} />

      {/* The shared blocks run in the same order here as in
          KOVaccineCoverageGraph — coverage map, coverage by group, avertable
          burden, then (S. pneumoniae only) the introduction shift, then the
          valency curve — so a reader who knows one organism's panel finds the
          same figure in the same place in the other. Keep the two in step when
          adding a block. */}

      {/* ── Coverage by country, region and income ──────────────────────── */}
      <CoverageMap
        items={rawData}
        countryOf={item => item.COUNTRY_ONLY}
        isTypeable={isTypeableSerotype}
        isCovered={isCoveredBySelected}
        formulationLabel={selectedComparison?.label ?? 'PCV13'}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      <CoverageByGroup
        items={rawData}
        countryOf={item => item.COUNTRY_ONLY}
        isTypeable={isTypeableSerotype}
        isCovered={isCoveredBySelected}
        formulationLabel={selectedComparison?.label ?? 'PCV13'}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Avertable resistant burden ──────────────────────────────────── */}
      <AvertableBurden
        items={rawData}
        isTypeable={isTypeableSerotype}
        isCovered={isCoveredBySelected}
        burdens={burdenOptions}
        burdenKey={burdenKey}
        onBurdenChange={setBurdenKey}
        effectiveness={effectiveness}
        onEffectivenessChange={setEffectiveness}
        formulationLabel={selectedComparison?.label ?? 'PCV13'}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Pre versus post PCV introduction ────────────────────────────── */}
      <IntroductionShift
        items={rawData}
        countryOf={item => item.COUNTRY_ONLY}
        yearOf={item => item.DATE}
        formulation={selectedComparison ?? PCV_BY_KEY.pcv13}
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Valency curve ───────────────────────────────────────────────── */}
      <ValencyCurve
        items={rawData}
        targetOf={item => (isTypeableSerotype(item) ? normalizeSerotype(item.Serotype) : null)}
        targetLabel="Serotypes"
        comparison={
          selectedComparison && coverageByFormulation[selectedComparison.key]
            ? {
                label: selectedComparison.label,
                percent: coverageByFormulation[selectedComparison.key].percent,
                colour: selectedComparison.colour,
              }
            : null
        }
        classes={classes}
      />

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Vaccine-type vs non-vaccine-type resistance ─────────────────── */}
      <Box className={classes.sectionTitle}>
        <Typography variant="body2" fontWeight={600}>
          Resistance in vaccine types versus non-vaccine types
        </Typography>
        <CitationTooltip
          reference="serotypeReplacement"
          extra="If non-vaccine types are the more resistant group, immunisation removes the susceptible fraction first and the remaining population is more resistant. This is the serotype-replacement question."
        />
      </Box>

      {vtComparison && (
        <>
          <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingBottom: '8px' }}>
            {selectedComparison.label}: {vtComparison.vtCount.toLocaleString()} vaccine-type and{' '}
            {vtComparison.nvtCount.toLocaleString()} non-vaccine-type genomes. Change the product in the plotting
            options panel.
          </Typography>
          <Box className={classes.heatmapArea} sx={{ maxHeight: 'unset' }}>
            <Box className={classes.headerRow}>
              <Box className={classes.serotypeLabel}>
                <Typography variant="caption" fontWeight={600}>
                  Drug
                </Typography>
              </Box>
              <Box className={classes.drugLabel}>
                <Typography variant="caption" fontWeight={600}>
                  Vaccine type
                </Typography>
              </Box>
              <Box className={classes.drugLabel}>
                <Typography variant="caption" fontWeight={600}>
                  Non-vaccine type
                </Typography>
              </Box>
              <Box className={classes.drugLabel}>
                <Typography variant="caption" fontWeight={600}>
                  Difference
                </Typography>
              </Box>
            </Box>
            {vtComparison.rows.map(row => {
              const difference = row.nvt.percent - row.vt.percent;
              // Non-overlapping Wilson intervals: a conservative flag that the
              // difference is unlikely to be noise.
              const separated =
                row.vt.total > 0 &&
                row.nvt.total > 0 &&
                (row.vt.ci.upper < row.nvt.ci.lower || row.nvt.ci.upper < row.vt.ci.lower);
              return (
                <Box key={row.label} className={classes.dataRow} sx={{ padding: '2px 0' }}>
                  <Box className={classes.serotypeLabel}>
                    <Typography variant="caption" sx={{ fontWeight: row.isMDR ? 700 : 400 }} noWrap>
                      {row.label}
                    </Typography>
                  </Box>
                  <Box className={classes.drugLabel}>
                    <Typography variant="caption">{formatPercentCI(row.vt.percent, row.vt.ci)}</Typography>
                  </Box>
                  <Box className={classes.drugLabel}>
                    <Typography variant="caption">{formatPercentCI(row.nvt.percent, row.nvt.ci)}</Typography>
                  </Box>
                  <Box className={classes.drugLabel}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: separated ? 700 : 400,
                        color: difference > 0 ? '#b71c1c' : difference < 0 ? '#2e7d32' : '#666',
                      }}
                    >
                      {difference > 0 ? '+' : ''}
                      {difference.toFixed(1)} pts{separated ? ' *' : ''}
                    </Typography>
                  </Box>
                </Box>
              );
            })}
          </Box>
          <Typography variant="caption" color="textSecondary" component="div" sx={{ paddingTop: '6px' }}>
            A positive difference means the non-vaccine types are the more resistant group. * marks rows whose 95%
            confidence intervals do not overlap.
          </Typography>
        </>
      )}

      <Divider sx={{ marginTop: '16px' }} />

      {/* ── Serotype × resistance matrix ────────────────────────────────── */}
      <Box className={classes.controlsRow}>
        <Box className={classes.legendBar} sx={{ padding: 0, paddingBottom: '4px' }}>
          <Typography variant="body2" fontWeight={600}>
            Serotype × Resistance
          </Typography>
          <Tooltip title="Resistance prevalence for each S. pneumoniae serotype across all drugs. Hover a cell for the serotype's counts and the lowest-valency PCV that covers it; the vaccine composition panel lists every product's serotypes. The row at the foot of the matrix gives the resistant-genome total per drug.">
            <InfoOutlined fontSize="small" sx={{ cursor: 'pointer', color: 'rgba(0,0,0,0.5)' }} />
          </Tooltip>
        </Box>
      </Box>

      <Box className={classes.legendBar}>
        <Typography variant="caption">0%</Typography>
        <Box
          className={classes.legendGradient}
          sx={{
            background: 'linear-gradient(to right, #e8f5e9 0%, #fff9c4 15%, #ffcc80 35%, #ef6c00 65%, #b71c1c 100%)',
          }}
        />
        <Typography variant="caption">60%+</Typography>
      </Box>

      <Box className={classes.graphWrapper}>
        <Box className={classes.heatmapArea}>
          {serotypes.length === 0 ? (
            <Box className={classes.noSelection}>
              <Typography variant="body2" color="textSecondary">
                No serotypes with N≥{MIN_SEROTYPE_COUNT}
              </Typography>
            </Box>
          ) : (
            <Box>
              <Box className={classes.headerRow}>
                <Box className={classes.serotypeLabel}>
                  <Typography variant="caption" fontWeight={600}>
                    Serotype
                  </Typography>
                </Box>
                {drugs.map(drug => (
                  <Box key={drug} className={classes.drugLabel}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '9px',
                        fontWeight: 600,
                        writingMode: 'vertical-rl',
                        transform: 'rotate(180deg)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {drug}
                    </Typography>
                  </Box>
                ))}
                <Box className={classes.drugLabel}>
                  <Typography
                    variant="caption"
                    sx={{
                      fontSize: '9px',
                      fontWeight: 700,
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                      color: '#d32f2f',
                    }}
                  >
                    MDR
                  </Typography>
                </Box>
              </Box>

              {serotypes.map(st => {
                const data = serotypeData[st];
                if (!data) return null;
                const isOthers = st === '__OTHERS__';
                const tier = isOthers ? null : pcvTierOf(st);

                return (
                  <Box
                    key={st}
                    className={classes.dataRow}
                    sx={
                      isOthers
                        ? { borderTop: '2px dashed #bbb', marginTop: '4px', backgroundColor: 'rgba(0,0,0,0.03)' }
                        : {}
                    }
                  >
                    <Box
                      className={classes.serotypeLabel}
                      sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}
                    >
                      {/* No vaccine-tier colour marker here: the colour key it
                          needed has been dropped, and two of its five tiers
                          read as the same colour at this size. The tier is
                          still named in each cell's tooltip and the vaccine
                          composition panel lists every product's serotypes. */}
                      <Typography
                        variant="caption"
                        sx={{
                          fontSize: '11px',
                          fontWeight: isOthers || tier ? 600 : 400,
                          fontStyle: isOthers ? 'italic' : 'normal',
                        }}
                        noWrap
                      >
                        {isOthers ? 'Others' : st}
                      </Typography>
                      <Typography variant="caption" sx={{ fontSize: '9px', color: '#999' }}>
                        ({data.count})
                      </Typography>
                    </Box>
                    {drugs.map(drug => {
                      const cellData = data.drugs[drug];
                      const value = cellData?.prevalence ?? 0;
                      return (
                        <Tooltip
                          key={`${st}-${drug}`}
                          title={
                            <Box>
                              <Typography variant="caption" fontWeight={600}>
                                {isOthers ? 'Others' : `Serotype ${st}`}
                                {tier ? ` · ${tier.label}` : ''} — {drug}
                              </Typography>
                              <br />
                              <Typography variant="caption">
                                Resistance: {value}% ({cellData?.count || 0}/{data.count})
                              </Typography>
                            </Box>
                          }
                          arrow
                          placement="top"
                        >
                          <Box className={classes.cell} sx={{ backgroundColor: getPrevalenceColor(value) }}>
                            {value > 0 && (
                              <Typography
                                variant="caption"
                                sx={{ fontSize: '8px', color: getTextColor(value), fontWeight: value > 30 ? 600 : 400 }}
                              >
                                {Math.round(value)}
                              </Typography>
                            )}
                          </Box>
                        </Tooltip>
                      );
                    })}
                    <Tooltip title={`MDR (≥${MDR_THRESHOLD} drug classes): ${data.mdr}%`} arrow placement="top">
                      <Box className={classes.cell} sx={{ backgroundColor: getPrevalenceColor(data.mdr) }}>
                        <Typography
                          variant="caption"
                          sx={{ fontSize: '8px', color: getTextColor(data.mdr), fontWeight: 600 }}
                        >
                          {Math.round(data.mdr)}
                        </Typography>
                      </Box>
                    </Tooltip>
                  </Box>
                );
              })}

              {/* Resistant-genome totals per drug, one row at the foot of the
                  matrix. Counts, not percentages, so these cells are left
                  uncoloured — running them through the prevalence gradient
                  would imply they are on the same scale as the grid above.
                  Sticky, because the matrix scrolls. */}
              <Box className={classes.totalRow}>
                <Box className={classes.serotypeLabel} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                  <Typography variant="caption" sx={{ fontSize: '11px', fontWeight: 700 }} noWrap>
                    Total
                  </Typography>
                  <Typography variant="caption" sx={{ fontSize: '9px', color: '#999' }}>
                    ({drugTotals.count.toLocaleString()})
                  </Typography>
                </Box>
                {drugs.map(drug => {
                  const count = drugTotals.drugs[drug] ?? 0;
                  const percent = drugTotals.count ? ((count / drugTotals.count) * 100).toFixed(1) : '0.0';
                  return (
                    <Tooltip
                      key={`total-${drug}`}
                      title={`${drug} total: ${count.toLocaleString()} resistant of ${drugTotals.count.toLocaleString()} genomes in the rows shown (${percent}%)`}
                      arrow
                      placement="top"
                    >
                      <Box className={classes.cell} sx={{ backgroundColor: '#f0f0f0', cursor: 'default' }}>
                        <Typography variant="caption" sx={{ fontSize: '9px', fontWeight: 700, color: '#333' }}>
                          {count.toLocaleString()}
                        </Typography>
                      </Box>
                    </Tooltip>
                  );
                })}
                <Tooltip
                  title={`MDR total: ${drugTotals.mdrCount.toLocaleString()} of ${drugTotals.count.toLocaleString()} genomes in the rows shown (${
                    drugTotals.count ? ((drugTotals.mdrCount / drugTotals.count) * 100).toFixed(1) : '0.0'
                  }%) resistant to ≥${MDR_THRESHOLD} drug classes`}
                  arrow
                  placement="top"
                >
                  <Box className={classes.cell} sx={{ backgroundColor: '#f0f0f0', cursor: 'default' }}>
                    <Typography variant="caption" sx={{ fontSize: '9px', fontWeight: 700, color: '#d32f2f' }}>
                      {drugTotals.mdrCount.toLocaleString()}
                    </Typography>
                  </Box>
                </Tooltip>
              </Box>
            </Box>
          )}
        </Box>

        <Box className={classes.rightSide}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Typography variant="body2" fontWeight={600}>
              Vaccine composition
            </Typography>
            <CitationTooltip reference="pcv15pcv20" />
          </Box>
          <Box className={classes.tooltipWrapper}>
            <Typography variant="caption" sx={{ lineHeight: 1.6 }}>
              <strong>PCV7:</strong> {PCV_BY_KEY.pcv7.serotypes.join(', ')}
              <br />
              <br />
              <strong>PCV10 adds:</strong>{' '}
              {PCV_BY_KEY.pcv10.serotypes.filter(s => !PCV_BY_KEY.pcv7.serotypes.includes(s)).join(', ')}
              <br />
              <br />
              <strong>PCV13 adds:</strong>{' '}
              {PCV_BY_KEY.pcv13.serotypes.filter(s => !PCV_BY_KEY.pcv10.serotypes.includes(s)).join(', ')}
              <br />
              <br />
              <strong>PCV15 adds:</strong>{' '}
              {PCV_BY_KEY.pcv15.serotypes.filter(s => !PCV_BY_KEY.pcv13.serotypes.includes(s)).join(', ')}
              <br />
              <br />
              <strong>PCV20 adds:</strong>{' '}
              {PCV_BY_KEY.pcv20.serotypes.filter(s => !PCV_BY_KEY.pcv15.serotypes.includes(s)).join(', ')}
              <br />
              <br />
              <strong>PCV21 (V116):</strong> an adult formulation, not cumulative over PCV20. It adds{' '}
              {PCV_BY_KEY.pcv21.serotypes.filter(s => !PCV_BY_KEY.pcv20.serotypes.includes(s)).join(', ')} and omits
              several paediatric types.
              <br />
              <br />
              <strong>Reading this plot:</strong> if vaccine types carry high resistance, immunisation can cut the
              resistant burden directly. If the non-vaccine types are the resistant ones, watch for replacement.
              <br />
              <br />
              <strong>MDR:</strong> resistant to ≥{MDR_THRESHOLD} drug classes.
            </Typography>
          </Box>
        </Box>
      </Box>

      <PlottingOptionsPanel show={showFilter} className={classes.floatingFilter} anchorRef={filterButtonRef}>
        <Card elevation={3}>
          <CardContent>
            <PlottingOptionsHeader onClose={() => setShowFilter && setShowFilter(false)} className={classes.titleWrapper} />
            <SelectCountry />
            <Box className={classes.panelSelectWrapper}>
              <Typography variant="caption" className={classes.panelLabel}>
                Compare vaccine types against
              </Typography>
              <Select
                value={comparisonFormulation}
                onChange={e => setComparisonFormulation(e.target.value)}
                size="small"
                fullWidth
                sx={{ fontSize: '13px' }}
              >
                {PCV_FORMULATIONS.map(f => (
                  <MenuItem key={f.key} value={f.key}>
                    {f.label}
                  </MenuItem>
                ))}
              </Select>
            </Box>
            <Box className={classes.panelSelectWrapper}>
              <Typography variant="caption" className={classes.panelLabel}>
                Serotypes shown in the matrix
              </Typography>
              <Select
                value={vaccineFilter}
                onChange={e => setVaccineFilter(e.target.value)}
                size="small"
                fullWidth
                sx={{ fontSize: '13px' }}
              >
                <MenuItem value="all">All serotypes</MenuItem>
                {PCV_FORMULATIONS.map(f => (
                  <MenuItem key={f.key} value={f.key}>
                    {f.label} only
                  </MenuItem>
                ))}
                <MenuItem value="non-vaccine">Non-vaccine types (outside PCV20)</MenuItem>
              </Select>
            </Box>
            <Box className={classes.panelSelectWrapper}>
              <Typography variant="caption" className={classes.panelLabel}>
                Sort by
              </Typography>
              <Select
                value={sortBy}
                onChange={e => setSortBy(e.target.value)}
                size="small"
                fullWidth
                sx={{ fontSize: '13px' }}
              >
                <MenuItem value="count">Sample count</MenuItem>
                <MenuItem value="resistance">Avg. resistance</MenuItem>
                <MenuItem value="mdr">MDR rate</MenuItem>
                <MenuItem value="alphabetical">Alphabetical</MenuItem>
              </Select>
            </Box>
          </CardContent>
        </Card>
      </PlottingOptionsPanel>
    </CardContent>
  );
};
