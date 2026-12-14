import { Clear, InfoOutlined } from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Divider,
  IconButton,
  ListItemText,
  MenuItem,
  Select,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Cell,
  Tooltip as ChartTooltip,
  LabelList,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { useAppSelector } from '../../../../stores/hooks';
import { darkGrey, hoverColor } from '../../../../util/colorHelper';
import { drugsSP } from '../../../../util/drugs';
import { longestVisualWidth, truncateWord } from '../../../../util/helpers';
import { isTouchDevice } from '../../../../util/isTouchDevice';
import { heatmapLegendGradient, heatmapTextColor, mixColorScale } from '../../Map/mapColorHelper';
import { SelectCountry } from '../../SelectCountry';
import { PlottingOptionsHeader } from '../../Shared/PlottingOptionsHeader';
import { PlottingOptionsPanel } from '../../Shared/PlottingOptionsPanel';
import { useStyles } from './SerotypeResistanceGraphMUI';

// Top axis area reserved for the rotated -45deg serotype column labels on the
// first chart. Allocated via XAxis height so the cell row stays at the bottom
// of the first chart, immediately adjacent to the next drug row below it.
const FIRST_ROW_AXIS_HEIGHT = 90;

// PCV vaccine coverage — canonical (non-zero-padded) serotype lists. Each PCV
// is a superset of the previous one, so a serotype's "tier" is the first PCV
// that covers it. These were dropped in #472 (treated as deferred); restored
// Dec 2026 — the vaccine layer is a core part of this plot.
const PCV7_SEROTYPES = ['4', '6B', '9V', '14', '18C', '19F', '23F'];
const PCV10_SEROTYPES = [...PCV7_SEROTYPES, '1', '5', '7F'];
const PCV13_SEROTYPES = [...PCV10_SEROTYPES, '3', '6A', '19A'];
const PCV15_SEROTYPES = [...PCV13_SEROTYPES, '22F', '33F'];
const PCV20_SEROTYPES = [...PCV15_SEROTYPES, '8', '10A', '11A', '12F', '15B'];

// Lowest tier first so `find` returns the PCV that introduced the serotype.
const PCV_TIERS = [
  { key: 'pcv7', label: 'PCV7', legend: 'PCV7', set: new Set(PCV7_SEROTYPES), color: '#e65c00' },
  { key: 'pcv10', label: 'PCV10', legend: 'PCV10+', set: new Set(PCV10_SEROTYPES), color: '#00796b' },
  { key: 'pcv13', label: 'PCV13', legend: 'PCV13+', set: new Set(PCV13_SEROTYPES), color: '#1565c0' },
  { key: 'pcv15', label: 'PCV15', legend: 'PCV15+', set: new Set(PCV15_SEROTYPES), color: '#2e7d32' },
  { key: 'pcv20', label: 'PCV20', legend: 'PCV20+', set: new Set(PCV20_SEROTYPES), color: '#7b1fa2' },
];
const PCV_TIER_BY_KEY = Object.fromEntries(PCV_TIERS.map(tier => [tier.key, tier]));
const OTHER_COLOR = '#9e9e9e';

// Fixed serotype column order, by vaccine coverage (Kat's spec) — i.e. PCV20 in
// tier order (PCV7 → PCV10 → PCV13 → PCV15 → PCV20 additions). Any serotype not
// in this list is bucketed into 'Other', which is always rendered last.
const SEROTYPE_ORDER = PCV20_SEROTYPES;
const SEROTYPE_ORDER_SET = new Set(SEROTYPE_ORDER);
const OTHER_LABEL = 'Other';

// Vaccine serotype-set selector. 'all' = every PCV20 serotype as its own column;
// a PCV key = only that vaccine's serotypes, everything else pooled into
// 'Other'; 'non-vaccine' = serotypes outside PCV20 individually (by count),
// with the PCV20 serotypes pooled into 'Other'.
const VACCINE_FILTER_OPTIONS = [
  { value: 'all', label: 'All serotypes' },
  ...PCV_TIERS.map(tier => ({ value: tier.key, label: `${tier.label} serotypes` })),
  { value: 'non-vaccine', label: 'Non-vaccine types (outside PCV20)' },
];

/** The PCV tier that first covers a serotype, or null for off-list / 'Other'. */
function serotypeTier(st) {
  if (!st || st === OTHER_LABEL) return null;
  return PCV_TIERS.find(tier => tier.set.has(st)) ?? null;
}

function serotypeTierColor(st) {
  return serotypeTier(st)?.color ?? OTHER_COLOR;
}

/** Strip leading zeros from a serotype's numeric prefix: "06B"→"6B", "09V"→"9V", "03"→"3". */
function normalizeSerotype(st) {
  if (st === null || st === undefined) return '';
  return st.toString().trim().replace(/^0+(\d)/, '$1');
}

export const SerotypeResistanceGraph = ({ showFilter, setShowFilter, filterButtonRef }) => {
  const classes = useStyles();
  const { t } = useTranslation();
  const [drugsSelected, setDrugsSelected] = useState([]);
  const [drugSearch, setDrugSearch] = useState('');
  const [vaccineFilter, setVaccineFilter] = useState('all');

  const organism = useAppSelector(state => state.dashboard.organism);
  const canGetData = useAppSelector(state => state.dashboard.canGetData);
  const rawDataAll = useAppSelector(state => state.graph.rawOrganismData);
  const actualCountry = useAppSelector(state => state.dashboard.actualCountry);
  const actualRegion = useAppSelector(state => state.dashboard.actualRegion);
  const economicRegions = useAppSelector(state => state.dashboard.economicRegions);
  const loadingPDF = useAppSelector(state => state.dashboard.loadingPDF);

  // Filter rawData by the country / region chosen in the floating plotting-options
  // panel. SelectCountry writes actualCountry / actualRegion into Redux.
  const rawData = useMemo(() => {
    if (!Array.isArray(rawDataAll) || rawDataAll.length === 0) return [];
    if (actualCountry && actualCountry !== 'All') {
      return rawDataAll.filter(item => item.COUNTRY_ONLY === actualCountry);
    }
    if (actualRegion && actualRegion !== 'All') {
      const regionCountries = economicRegions?.[actualRegion] ?? [];
      const inRegion = new Set(regionCountries);
      return rawDataAll.filter(item => inRegion.has(item.COUNTRY_ONLY));
    }
    return rawDataAll;
  }, [rawDataAll, actualCountry, actualRegion, economicRegions]);

  // Available drug rows for S. pneumoniae (Pansusceptible is not a resistance row).
  const drugOptions = useMemo(() => drugsSP.filter(d => d !== 'Pansusceptible'), []);

  const filteredDrugOptions = useMemo(() => {
    return drugOptions.filter(option => option.toLowerCase().includes(drugSearch.toLowerCase()));
  }, [drugOptions, drugSearch]);

  // Default to showing every drug as a row.
  useEffect(() => {
    setDrugsSelected(drugOptions);
  }, [drugOptions]);

  // Build the serotype × drug matrix from the raw genome data.
  // Columns = serotypes in scope for the vaccine filter, ordered by
  // SEROTYPE_ORDER (or by count for non-vaccine types), with 'Other' last
  // pooling every genome outside that scope.
  const { columns, columnTotals, resistanceByColumn } = useMemo(() => {
    if (rawData.length === 0 || organism !== 'strepneumo') {
      return { columns: [], columnTotals: {}, resistanceByColumn: {} };
    }

    const totals = {};
    const resistant = {};

    const bump = (col, item) => {
      totals[col] = (totals[col] || 0) + 1;
      if (!resistant[col]) resistant[col] = {};
      drugOptions.forEach(drug => {
        if (item[drug] === '1' || item[drug] === 1) {
          resistant[col][drug] = (resistant[col][drug] || 0) + 1;
        }
      });
    };

    const activeTier = PCV_TIER_BY_KEY[vaccineFilter];
    const inScope = st => {
      if (vaccineFilter === 'non-vaccine') return !SEROTYPE_ORDER_SET.has(st);
      if (activeTier) return activeTier.set.has(st);
      return SEROTYPE_ORDER_SET.has(st);
    };

    rawData.forEach(item => {
      const st = normalizeSerotype(item.Serotype);
      // Missing / untyped serotypes always pool into 'Other'.
      const col = st && st !== '-' && inScope(st) ? st : OTHER_LABEL;
      bump(col, item);
    });

    // Fixed vaccine order for PCV views; non-vaccine types have no canonical
    // order, so rank them by genome count. Then append 'Other' when anything
    // fell outside the scope.
    const presentColumns =
      vaccineFilter === 'non-vaccine'
        ? Object.keys(totals)
            .filter(col => col !== OTHER_LABEL)
            .sort((a, b) => totals[b] - totals[a])
        : SEROTYPE_ORDER.filter(st => totals[st] > 0);
    if (totals[OTHER_LABEL] > 0) presentColumns.push(OTHER_LABEL);

    return { columns: presentColumns, columnTotals: totals, resistanceByColumn: resistant };
  }, [rawData, organism, drugOptions, vaccineFilter]);

  // What 'Other' means depends on the active vaccine scope.
  const otherDescription = useMemo(() => {
    if (vaccineFilter === 'non-vaccine') return `${OTHER_LABEL} (PCV20 serotypes)`;
    const activeTier = PCV_TIER_BY_KEY[vaccineFilter];
    if (activeTier) return `${OTHER_LABEL} (not in ${activeTier.label})`;
    return `${OTHER_LABEL} (outside PCV20)`;
  }, [vaccineFilter]);

  // One row per selected drug; within a row, one square per serotype column.
  const chartRows = useMemo(() => {
    if (columns.length === 0 || drugsSelected.length === 0) return [];

    return drugsSelected.map(drug => ({
      name: drug,
      items: columns.map(col => {
        const total = columnTotals[col] || 0;
        const count = resistanceByColumn[col]?.[drug] || 0;
        const percentage = total ? Number(((count / total) * 100).toFixed(2)) : 0;
        return {
          itemName: col,
          typeName: drug,
          count,
          total,
          percentage,
          index: 1,
        };
      }),
    }));
  }, [columns, drugsSelected, columnTotals, resistanceByColumn]);

  const yAxisWidth = useMemo(() => longestVisualWidth(drugsSelected ?? []), [drugsSelected]);

  function handleChangeDrugsSelected({ event = null, all = false }) {
    const value = event?.target.value;

    if (value?.length === 1 && value[0] === undefined) return;

    if (!all) {
      setDrugsSelected(value);
      return;
    }

    if (drugsSelected.length === filteredDrugOptions.length) {
      setDrugsSelected([]);
      return;
    }
    setDrugsSelected(filteredDrugOptions);
  }

  function handleChangeDrugSearch(event) {
    event.stopPropagation();
    setDrugSearch(event.target.value);
  }

  function clearDrugSearch(event) {
    event.stopPropagation();
    setDrugSearch('');
  }

  if (!canGetData || organism !== 'strepneumo') return null;

  return (
    <CardContent className={classes.serotypeResistanceGraph}>
      <div className={classes.graphWrapper}>
        <div className={classes.graph} style={loadingPDF ? { overflow: 'visible' } : undefined} id="VAC">
          {chartRows.map((row, index) => (
            <ResponsiveContainer
              key={`serotype-heatmap-${index}`}
              width={yAxisWidth + 65 * columns.length}
              height={index === 0 ? 65 + FIRST_ROW_AXIS_HEIGHT : 65}
            >
              <ScatterChart cursor={isTouchDevice() ? 'default' : 'pointer'} margin={{ top: 0, bottom: 0 }}>
                <XAxis
                  type="category"
                  dataKey="itemName"
                  interval={0}
                  height={index === 0 ? FIRST_ROW_AXIS_HEIGHT : 0}
                  tick={
                    index === 0
                      ? props => {
                          const title = props.payload.value;
                          const tier = serotypeTier(title);
                          const tooltip = title === OTHER_LABEL ? otherDescription : tier ? `${title} · ${tier.label}` : title;
                          return (
                            <Tooltip title={tooltip} placement="top">
                              <g>
                                <text
                                  x={props.x}
                                  y={props.y}
                                  fontSize="14px"
                                  dy={-10}
                                  textAnchor="start"
                                  transform={`rotate(-45, ${props.x}, ${props.y})`}
                                  fill="rgb(128,128,128)"
                                >
                                  {truncateWord(title)}
                                </text>
                                {/* Vaccine-tier colour band sitting just above the column's cells. */}
                                <rect
                                  x={props.x - 28}
                                  y={props.y - 6}
                                  width={56}
                                  height={4}
                                  rx={1}
                                  fill={serotypeTierColor(title)}
                                />
                              </g>
                            </Tooltip>
                          );
                        }
                      : false
                  }
                  axisLine={false}
                  orientation="top"
                />

                <YAxis
                  type="number"
                  dataKey="index"
                  name={row.name.toLowerCase()}
                  tick={false}
                  tickLine={false}
                  axisLine={false}
                  domain={[1, 1]}
                  label={{ value: row.name, position: 'insideRight' }}
                  width={yAxisWidth}
                />

                <ZAxis type="number" dataKey="percentage" range={[3500, 3500]} />

                <ChartTooltip
                  cursor={{ fill: hoverColor }}
                  wrapperStyle={{ zIndex: 100 }}
                  offset={40}
                  content={({ payload, active }) => {
                    if (payload !== null && active && payload.length) {
                      const point = payload[0]?.payload;
                      const tier = serotypeTier(point.itemName);
                      const serotypeLabel =
                        point.itemName === OTHER_LABEL
                          ? otherDescription
                          : `Serotype ${point.itemName}${tier ? ` · ${tier.label}` : ''}`;
                      return (
                        <div
                          className={classes.chartTooltipLabel}
                          style={{ marginTop: index + 1 === chartRows.length ? -40 : 0 }}
                        >
                          <Typography variant="body1" fontWeight="500">
                            {serotypeLabel}
                          </Typography>
                          <Typography variant="caption" fontWeight="500">
                            Total: {point.total}
                          </Typography>
                          <Typography variant="body2">
                            {`${point.typeName}: ${point.count} (${point.percentage}%)`}
                          </Typography>
                        </div>
                      );
                    }
                    return null;
                  }}
                />

                <Scatter data={row.items} shape="square">
                  {row.items.map((option, cellIndex) => (
                    <Cell
                      key={`serotype-cell-${cellIndex}`}
                      fill={option.percentage === 0 ? darkGrey : mixColorScale(option.percentage)}
                    />
                  ))}
                  <LabelList
                    dataKey="percentage"
                    fontSize={12}
                    content={({ x, y, value }) => {
                      return (
                        <text
                          x={x + 33}
                          y={y + 38}
                          textAnchor="middle"
                          fontSize={15}
                          fontWeight={600}
                          fill={heatmapTextColor(value)}
                          pointerEvents="none"
                        >
                          {value}
                        </text>
                      );
                    }}
                  />
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          ))}
        </div>
      </div>

      {(columns.length === 0 || drugsSelected.length === 0) && (
        <Box className={classes.nothingSelected}>
          <Typography fontWeight={600}>{t('common.noDataToShow')}</Typography>
        </Box>
      )}

      <Divider className={classes.divider} />
      <div className={classes.bottomLegend}>
        <div className={classes.legend}>
          <Typography fontSize="0.75rem">0%</Typography>
          <Box className={classes.singleBox} sx={{ backgroundColor: darkGrey }} />
        </div>
        <div className={classes.legend}>
          <Typography fontSize="0.75rem">1%</Typography>
          <Box className={classes.gradientBox} style={{ backgroundImage: heatmapLegendGradient() }} />
          <Typography fontSize="0.75rem">100%</Typography>
        </div>
      </div>
      {/* Vaccine-tier legend for the colour bands above the serotype columns. */}
      <div className={classes.vaccineLegend}>
        <Typography fontSize="0.75rem" fontWeight={600}>
          Vaccine coverage:
        </Typography>
        {PCV_TIERS.map(tier => (
          <div key={`vaccine-legend-${tier.key}`} className={classes.legend}>
            <Box className={classes.vaccineBox} sx={{ backgroundColor: tier.color }} />
            <Typography fontSize="0.75rem">{tier.legend}</Typography>
          </div>
        ))}
        <div className={classes.legend}>
          <Box className={classes.vaccineBox} sx={{ backgroundColor: OTHER_COLOR }} />
          <Typography fontSize="0.75rem">Non-vaccine</Typography>
        </div>
      </div>

      <PlottingOptionsPanel show={showFilter} className={classes.floatingFilter} anchorRef={filterButtonRef}>
          <Card elevation={3}>
            <CardContent>
              <PlottingOptionsHeader
                onClose={() => setShowFilter && setShowFilter(false)}
                className={classes.titleWrapper}
              />
              <div className={classes.selectsWrapper}>
                <SelectCountry />
                <div className={classes.selectPreWrapper}>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">Vaccine serotype set</Typography>
                      <Tooltip
                        title="Resistance prevalence per S. pneumoniae serotype. Columns are ordered by PCV coverage (PCV7 → PCV20, colour band per tier). Pick a vaccine to focus on its serotypes — everything outside it is pooled into 'Other' — or 'Non-vaccine types' to see the serotypes PCV20 does not cover."
                        placement="top"
                      >
                        <InfoOutlined color="action" fontSize="small" className={classes.labelTooltipIcon} />
                      </Tooltip>
                    </div>
                    <Select
                      value={vaccineFilter}
                      onChange={event => setVaccineFilter(event.target.value)}
                      disabled={organism === 'none'}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{ classes: { paper: classes.menuPaper, list: classes.selectMenu } }}
                    >
                      {VACCINE_FILTER_OPTIONS.map(option => (
                        <MenuItem key={`vaccine-filter-${option.value}`} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">{t('common.selectDrug')}</Typography>
                    </div>
                    <Select
                      multiple
                      value={drugsSelected}
                      onChange={event => handleChangeDrugsSelected({ event })}
                      displayEmpty
                      disabled={organism === 'none'}
                      endAdornment={
                        <Button
                          variant="outlined"
                          className={classes.selectButton}
                          onClick={() => handleChangeDrugsSelected({ all: true })}
                          disabled={organism === 'none'}
                          color={drugsSelected.length === filteredDrugOptions.length ? 'error' : 'primary'}
                        >
                          {drugsSelected.length === filteredDrugOptions.length
                            ? t('common.clearAll')
                            : t('common.selectAll')}
                        </Button>
                      }
                      inputProps={{ className: classes.multipleSelectInput }}
                      MenuProps={{
                        disableAutoFocusItem: true,
                        classes: { paper: classes.menuPaper, list: classes.selectMenu },
                      }}
                      renderValue={selected => <div>{`${selected?.length} of ${drugOptions.length} selected`}</div>}
                      onClose={clearDrugSearch}
                    >
                      <Box
                        className={classes.selectSearch}
                        onClick={e => e.stopPropagation()}
                        onKeyDown={e => e.stopPropagation()}
                      >
                        <TextField
                          variant="standard"
                          placeholder={'Search for more...'}
                          fullWidth
                          value={drugSearch}
                          onChange={handleChangeDrugSearch}
                          InputProps={
                            drugSearch === ''
                              ? undefined
                              : {
                                  endAdornment: (
                                    <IconButton size="small" onClick={clearDrugSearch}>
                                      <Clear />
                                    </IconButton>
                                  ),
                                }
                          }
                        />
                      </Box>
                      {filteredDrugOptions.map((option, index) => (
                        <MenuItem key={`serotype-drug-option-${index}`} value={option}>
                          <Checkbox checked={drugsSelected.indexOf(option) > -1} />
                          <ListItemText primary={option} />
                        </MenuItem>
                      ))}
                    </Select>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </PlottingOptionsPanel>
    </CardContent>
  );
};
