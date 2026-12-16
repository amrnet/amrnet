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
import { useStyles } from './BubbleHPGraphMUI';
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  ScatterChart,
  Scatter,
  ZAxis,
  Cell,
  LabelList,
} from 'recharts';
import { useAppSelector, useAppDispatch } from '../../../../stores/hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { darkGrey, hoverColor } from '../../../../util/colorHelper';
import { isTouchDevice } from '../../../../util/isTouchDevice';
import { statKeys } from '../../../../util/drugClassesRules';
import {
  drugAcronyms,
  drugAcronymsOpposite,
  MARKER_VIEWS_WITHOUT_SUMMARY,
  organismDrugLabel,
  organismDrugName,
  WITHOUT_OWN_MARKERS,
  isHiddenDrug,
} from '../../../../util/drugs';
import { mixColorScale } from '../../Map/mapColorHelper';
import { longestVisualWidth } from '../../../../util/helpers';
import { Clear, Close, InfoOutlined } from '@mui/icons-material';
import {setResetBool} from '../../../../stores/slices/graphSlice';
import { useTranslation } from 'react-i18next';
import { PlottingOptionsPanel } from '../../Shared/PlottingOptionsPanel';

export const BubbleHPGraph = ({ showFilter, setShowFilter, filterButtonRef }) => {
  const classes = useStyles();
  const dispatch = useAppDispatch();
  const [xAxisSelected, setXAxisSelected] = useState([]);
  const [yAxisSelected, setYAxisSelected] = useState([]);
  const [regionSelected, setRegionSelected] = useState('All');
  const [countrySelected, setCountrySelected] = useState('All');
  const [genotypeSearch, setGenotypeSearch] = useState('');
  const [plotChart, setPlotChart] = useState(() => {});
  const [resetCounter, setResetCounter] = useState(0);
  const { t } = useTranslation();

  const organism = useAppSelector((state) => state.dashboard.organism);
  const canGetData = useAppSelector((state) => state.dashboard.canGetData);
  const mapData = useAppSelector((state) => state.map.mapDataNoPathotype);
  const mapRegionData = useAppSelector((state) => state.map.mapRegionDataNoPathotype);
  const canFilterData = useAppSelector((state) => state.dashboard.canFilterData);
  const economicRegions = useAppSelector((state) => state.dashboard.economicRegions);
  const countriesForFilter = useAppSelector((state) => state.graph.countriesForFilter);
  const resetBool = useAppSelector(state => state.graph.resetBool);

  const selectLabel = useMemo(
    () => (organism.includes('sentericaints') || organism.includes('senterica') ? 'serotypes' : 'pathotypes'),
    [organism],
  );

  const selectedCRData = useMemo(() => {
    return (countrySelected !== 'All' ? mapData : mapRegionData).find(
      (x) => x.name === (countrySelected !== 'All' ? countrySelected : regionSelected),
    );
  }, [countrySelected, mapData, mapRegionData, regionSelected]);

  const resistanceOptions = useMemo(() => {
    const options = statKeys[organism] ? statKeys[organism] : statKeys['others'];
    // This plot asks which determinants sit behind each entry, so an entry with
    // none of its own must not be offered: MDR and XDR count resistant classes
    // and Pansusceptible is the absence of resistance.
    const hidesSummary = MARKER_VIEWS_WITHOUT_SUMMARY.includes(organism);
    const resistance = options
      .filter(
        (option) =>
          option.resistanceView &&
          !(hidesSummary && WITHOUT_OWN_MARKERS.includes(option.name)) &&
          !isHiddenDrug(organism, option.name),
      )
      .map((option) => option.name);
    const drugs = {};

    resistance.forEach((drug) => {
      const stats = selectedCRData?.stats;

      if (!stats) return;

      if (!(drug in drugs)) {
        drugs[drug] = stats[drug]?.count ?? 0;
        return;
      }

      drugs[drug] += stats[drug]?.count ?? 0;
    });

    return (
      Object.entries(drugs)
        .filter((x) => x[1] > 0)
        .map((x) => x[0]) ?? []
    );
  }, [organism, selectedCRData?.stats]);

  const xAxisOptions = useMemo(() => {
    return selectedCRData?.stats.PATHOTYPE?.items?.map((x) => x.name) ?? [];
  }, [selectedCRData]);

  const filteredXAxisOptions = useMemo(() => {
    const filteredOptions = xAxisOptions.filter((option) =>
      option.toLowerCase().includes(genotypeSearch.toLowerCase()),
    );

    return filteredOptions;
  }, [xAxisOptions, genotypeSearch]);

  const yAxisOptions = useMemo(() => {
    return resistanceOptions;
  }, [resistanceOptions]);

  const filteredRegions = useMemo(() => {
    return mapRegionData
      .filter((x) => x.count >= 20 && x.name !== 'All')
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [mapRegionData]);

  const filteredCountries = useMemo(() => {
    const countries =
      regionSelected === 'All' ? countriesForFilter : economicRegions[regionSelected];

    return mapData
      .filter((x) => countries.includes(x.name))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [countriesForFilter, economicRegions, mapData, regionSelected]);

  useEffect(() => {
    setXAxisSelected(xAxisOptions?.slice(0, 10));
  }, [xAxisOptions]);

  useEffect(() => {
    setYAxisSelected(yAxisOptions);
  }, [yAxisOptions]);

  const yAxisWidth = useMemo(() => {
    return longestVisualWidth(xAxisSelected ?? []);
  }, [xAxisSelected]);

  const getOptionLabel = useCallback(
    (item) => {
      const totalCount =
        selectedCRData?.stats.PATHOTYPE?.items.find((x) => x.name === item)?.count ?? 0;

      return `${item} (total N=${totalCount})`;
    },
    [selectedCRData],
  );

  const getOptionLabelY = useCallback((item) => {
    return organismDrugLabel(organism, item) ?? drugAcronymsOpposite[drugAcronyms[item] ?? item] ?? item;
  }, []);

  function handleChangeXAxisSelected({ event = null, all = false }) {
    const value = event?.target.value;

    if (value?.length === 1 && value[0] === undefined) {
      return;
    }

    if (!all) {
      setXAxisSelected(value);
      return;
    }

    if (xAxisOptions?.length === xAxisSelected?.length) {
      setXAxisSelected([]);
      return;
    }

    setXAxisSelected(xAxisOptions?.slice());
  }

  function handleChangeYAxisSelected({ event = null, all = false }) {
    const value = event?.target.value;

    if (!all) {
      setYAxisSelected(value);
      return;
    }

    if (yAxisOptions?.length === yAxisSelected?.length) {
      setYAxisSelected([]);
      return;
    }

    setYAxisSelected(yAxisOptions?.slice());
  }

  function hangleChangeSearch(event) {
    event.stopPropagation();
    setGenotypeSearch(event.target.value);
  }

  function clearSearch(event) {
    event.stopPropagation();
    setGenotypeSearch('');
  }

  function handleChangeRegion(event) {
    setCountrySelected('All');
    setRegionSelected(event.target.value);
  }

  function handleChangeCountry(event) {
    const country = event.target.value;

    if (!(regionSelected !== 'All' && country === 'All')) {
      const region =
        Object.keys(economicRegions).find((key) => economicRegions[key].includes(country)) ?? 'All';
      setRegionSelected(region);
    }

    setCountrySelected(country);
  }

  const getTitle = useCallback((value) => {
    return (
      organismDrugName(organism, value) ??
      drugAcronymsOpposite[value] ??
      Object.keys(drugAcronyms).find((key) => drugAcronyms[key] === value) ??
      value
    );
  }, []);

  const configuredMapData = useMemo(() => {
    if (!selectedCRData || yAxisSelected.length === 0) {
      return [];
    }

    return selectedCRData?.stats.PATHOTYPE?.items
      ?.filter((item) => xAxisSelected?.includes(item.name))
      .map((item) => {
        const itemData = { name: item.name, items: [] };

        // Driven by the selected drugs rather than by the keys the entry
        // happens to carry: an entry leaves out a drug that scored zero, and
        // such a drug still belongs on the plot as an empty cell.
        yAxisSelected.forEach((key) => {
          const value = item.drugs?.[key];
          itemData.items.push({
            itemName: organismDrugLabel(organism, key) ?? drugAcronyms[key] ?? key,
            drugName: key,
            percentage: value?.percentage ?? 0,
            count: value?.count ?? 0,
            index: 1,
            typeName: item.name,
            total: item.count,
          });
        });

        // Same order as resistanceOptions, which is statKeys[organism] filtered
        // by resistanceView — the list this plot's own drug selector renders.
        // itemName holds the acronym, so sorting on it ordered the columns by
        // acronym while the labels read as drug names, putting SXT before TET
        // and TMP. The moveToStart/moveToEnd calls below still compare
        // acronyms, which is what itemName holds.
        const orderOf = (name) => {
          const i = resistanceOptions.indexOf(name);
          return i === -1 ? Number.MAX_SAFE_INTEGER : i;
        };
        itemData.items.sort((a, b) => orderOf(a.drugName) - orderOf(b.drugName));

        const moveToStart = (name) => {
          const i = itemData.items.findIndex((x) => x.itemName === name);
          if (i >= 0) itemData.items.unshift(...itemData.items.splice(i, 1));
        };

        const moveToEnd = (name) => {
          const i = itemData.items.findIndex((x) => x.itemName === name);
          if (i >= 0) itemData.items.push(...itemData.items.splice(i, 1));
        };

        if (['styphi', 'sentericaints'].includes(organism)) {
          ['CRO', 'CipR', 'CipNS'].forEach(moveToStart);
        }

        ['MDR', 'XDR', 'PAN', 'SUS'].forEach(moveToEnd);

        return itemData;
      });
  }, [organism, resistanceOptions, selectedCRData, xAxisSelected, yAxisSelected]);

  useEffect(() => {
    if (canGetData) {
      setPlotChart(() => {
        return (
          <>
            {configuredMapData?.map((item, index) => {
              return (
                <ResponsiveContainer
                  key={`heatmap-graph-${index}`}
                  width={yAxisWidth + 65 * yAxisSelected.length}
                  height={index === 0 ? 105 : 65}
                  style={{ paddingTop: index === 0 ? 40 : 0 }}
                >
                  <ScatterChart
                    cursor={isTouchDevice() ? 'default' : 'pointer'}
                    margin={{ bottom: index === 0 ? -20 : 20 }}
                  >
                    <XAxis
                      type="category"
                      dataKey="itemName"
                      interval={0}
                      tick={
                        index === 0
                          ? (props) => {
                              const title = getTitle(props.payload.value);

                              return (
                                <Tooltip title={title} placement="top">
                                  <text
                                    x={props.x}
                                    y={props.y}
                                    fontSize="14px"
                                    dy={-10}
                                    textAnchor="start"
                                    transform={`rotate(-45, ${props.x}, ${props.y})`}
                                    fill="rgb(128,128,128)"
                                  >
                                    {props.payload.value}
                                  </text>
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
                      name={item.name.toLowerCase()}
                      tick={false}
                      tickLine={false}
                      axisLine={false}
                      domain={[1, 1]}
                      label={{ value: item.name, position: 'insideRight' }}
                      width={yAxisWidth}
                    />

                    <ZAxis type="number" dataKey="percentage" range={[3500, 3500]} />

                    <ChartTooltip
                      cursor={{ fill: hoverColor }}
                      wrapperStyle={{ zIndex: 100 }}
                      offset={40}
                      content={({ payload, active }) => {
                        if (payload !== null && active) {
                          const title = getTitle(payload[0]?.payload.itemName);
                          return (
                            <div
                              className={classes.chartTooltipLabel}
                              style={{
                                marginTop:
                                  index + 1 === configuredMapData.length
                                    ? -40
                                    : index === 0
                                    ? 40
                                    : 0,
                              }}
                            >
                              <Typography variant="body1" fontWeight="500">
                                {payload[0]?.payload.typeName}
                              </Typography>
                              <Typography variant="caption" fontWeight="500">
                                Total: {payload[0]?.payload.total}
                              </Typography>
                              <Typography variant="body2">
                                {`${title}: ${payload[0]?.payload.count} (${payload[0]?.payload.percentage}%)`}
                              </Typography>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />

                    <Scatter data={item.items} shape="square">
                      {item.items.map((option, index) => (
                        <Cell
                          name={option.drug}
                          key={`bubble-cell-${index}`}
                          fill={
                            option.percentage === 0
                              ? darkGrey
                              : mixColorScale(option.percentage)
                          }
                        />
                      ))}
                      <LabelList
                        dataKey="percentage"
                        fontSize={12}
                        content={({ x, y, value, z }) => {
                          return (
                            <text
                              x={x + 33}
                              y={y + 38}
                              textAnchor="middle"
                              fontSize={15}
                              fontWeight={600}
                              fill={value === 0 || value > 10 ?  '#000' : '#fff'}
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
              );
            })}
          </>
        );
      });
    }
  }, [configuredMapData, yAxisWidth, canGetData, resetCounter]);

useEffect(() => {
  if(resetBool){
    setRegionSelected('All');
    setCountrySelected('All');
    setXAxisSelected(xAxisOptions?.slice(0, 10) || []);
    setYAxisSelected(yAxisOptions || []);
    setResetCounter(prev => prev + 1); // This will cascade through all effects
    dispatch(setResetBool(false));
  }
}, [resetBool, xAxisOptions, yAxisOptions, resetCounter])

  return (
    <CardContent className={classes.bubbleHeatmapGraph}>
      <div className={classes.graphWrapper}>
        <div className={classes.graph} id="BHP">
          {plotChart}
        </div>
      </div>
      {yAxisSelected.length === 0 && (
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
          <Box className={classes.gradientBox} />
          <Typography fontSize="0.75rem">100%</Typography>
        </div>
      </div>
      <PlottingOptionsPanel show={showFilter && !canFilterData} className={classes.floatingFilter} anchorRef={filterButtonRef}>
          <Card elevation={3}>
            <CardContent>
              <div className={classes.titleWrapper}>
                <Typography variant="h6">{t('dashboard.filters.plotOptions.title')}</Typography>
                <Tooltip title={t('dashboard.filters.plotOptions.hideTooltip')} placement="top">
                  <IconButton onClick={() => setShowFilter(false)}>
                    <Close fontSize="small" />
                  </IconButton>
                </Tooltip>
              </div>
              <div className={classes.selectsWrapper}>
                <div className={classes.selectPreWrapper}>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">{t('common.selectRegion')}</Typography>
                      <Tooltip title={t('common.n20RegionsTooltip')} placement="top">
                        <InfoOutlined
                          color="action"
                          fontSize="small"
                          className={classes.labelTooltipIcon}
                        />
                      </Tooltip>
                    </div>
                    <Select
                      value={regionSelected}
                      onChange={handleChangeRegion}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{
                        classes: { paper: classes.menuPaper, list: classes.selectMenu },
                      }}
                      disabled={organism === 'none'}
                      renderValue={(selected) => {
                        if (selected === 'All') {
                          return t('common.allRegions');
                        }
                        return selected;
                      }}
                    >
                      <MenuItem value="All">{t('common.allRegions')}</MenuItem>
                      {filteredRegions.map((region, index) => {
                        return (
                          <MenuItem key={index + 'mapview'} value={region.name}>
                            {region.name} (total N={region.count})
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">{t('common.selectCountry')}</Typography>
                    </div>
                    <Select
                      value={countrySelected}
                      onChange={handleChangeCountry}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{
                        classes: { paper: classes.menuPaper, list: classes.selectMenu },
                      }}
                      disabled={organism === 'none'}
                      renderValue={(selected) => {
                        if (selected === 'All') {
                          return regionSelected !== 'All'
                            ? 'All countries in region'
                            : 'All countries';
                        }
                        return selected;
                      }}
                    >
                      <MenuItem value="All">
                        {regionSelected !== 'All' ? 'All countries in region' : 'All countries'}
                      </MenuItem>
                      {filteredCountries.map((country, index) => {
                        return (
                          <MenuItem key={index + 'mapview'} value={country.name}>
                            {country.name} (total N={country.count})
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </div>
                </div>
                <div className={classes.selectPreWrapper}>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">Select {selectLabel}</Typography>
                    </div>
                    <Select
                      multiple
                      value={xAxisSelected}
                      onChange={(event) => handleChangeXAxisSelected({ event })}
                      displayEmpty
                      disabled={organism === 'none'}
                      endAdornment={
                        <Button
                          variant="outlined"
                          className={classes.selectButton}
                          onClick={() => handleChangeXAxisSelected({ all: true })}
                          disabled={organism === 'none'}
                          color={
                            xAxisSelected?.length === xAxisOptions?.length ? 'error' : 'primary'
                          }
                        >
                          {xAxisSelected?.length === xAxisOptions?.length
                            ? t('common.clearAll') : t('common.selectAll')}
                        </Button>
                      }
                      inputProps={{ className: classes.multipleSelectInput }}
                      MenuProps={{
                        disableAutoFocusItem: true,
                        classes: { paper: classes.menuPaper, list: classes.selectMenu },
                      }}
                      renderValue={(selected) => (
                        <div>{`${t('common.selectedOfTotal', { selected: selected?.length ?? 0, total: xAxisOptions?.length ?? 0 })}`}</div>
                      )}
                    >
                      <Box
                        className={classes.selectSearch}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <TextField
                          variant="standard"
                          placeholder={t('common.search')}
                          fullWidth
                          value={genotypeSearch}
                          onChange={hangleChangeSearch}
                          InputProps={
                            genotypeSearch === ''
                              ? undefined
                              : {
                                  endAdornment: (
                                    <IconButton size="small" onClick={clearSearch}>
                                      <Clear />
                                    </IconButton>
                                  ),
                                }
                          }
                        />
                      </Box>
                      {filteredXAxisOptions?.map((option, index) => (
                        <MenuItem key={`geo-x-axis-option-${index}`} value={option}>
                          <Checkbox checked={xAxisSelected?.indexOf(option) > -1} />
                          <ListItemText primary={getOptionLabel(option)} />
                        </MenuItem>
                      ))}
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">{t('common.selectDrugs')}</Typography>
                    </div>
                    <Select
                      multiple
                      value={yAxisSelected}
                      onChange={(event) => handleChangeYAxisSelected({ event })}
                      displayEmpty
                      disabled={organism === 'none'}
                      endAdornment={
                        <Button
                          variant="outlined"
                          className={classes.selectButton}
                          onClick={() => handleChangeYAxisSelected({ all: true })}
                          disabled={organism === 'none'}
                          color={
                            yAxisSelected?.length === yAxisOptions?.length ? 'error' : 'primary'
                          }
                        >
                          {yAxisSelected?.length === yAxisOptions?.length
                            ? t('common.clearAll') : t('common.selectAll')}
                        </Button>
                      }
                      inputProps={{ className: classes.multipleSelectInput }}
                      MenuProps={{
                        classes: { paper: classes.menuPaper, list: classes.selectMenu },
                      }}
                      renderValue={(selected) => (
                        <div>{`${selected?.length} of ${yAxisOptions.length} selected`}</div>
                      )}
                    >
                      {yAxisOptions.sort().map((option, index) => (
                        <MenuItem key={`geo-y-axis-option-${index}`} value={option}>
                          <Checkbox checked={yAxisSelected.indexOf(option) > -1} />
                          <ListItemText primary={getOptionLabelY(option)} />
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
