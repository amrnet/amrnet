import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  IconButton,
  ListItemText,
  MenuItem,
  Select,
  Tooltip,
  Typography,
} from '@mui/material';
import { useStyles } from './TrendLineGraphMUI';
import {
  Brush,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  LineChart,
  Line,
  Label,
} from 'recharts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppSelector, useAppDispatch } from '../../../../stores/hooks';
import { isTouchDevice } from '../../../../util/isTouchDevice';
import { hoverColor, lightGrey } from '../../../../util/colorHelper';
import { Close, InfoOutlined } from '@mui/icons-material';
import {
  drugAcronyms,
  drugAcronymsOpposite,
  getDrugClasses,
  organismDrugLabel,
} from '../../../../util/drugs';
import { getRange } from '../../../../util/helpers';
import { setDrugClass, setDrugGene , setColoredOptions} from '../../../../stores/slices/graphSlice';
import { PlottingOptionsHeader } from '../../Shared/PlottingOptionsHeader';
import { useTranslation } from 'react-i18next';

const dataViewOptions = [
  { label: 'Number per year', value: 'number' },
  { label: 'Percentage per year', value: 'percentage' },
];

export const TrendLineGraph = ({ showFilter, setShowFilter }) => {
  const classes = useStyles();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [currentTooltip, setCurrentTooltip] = useState(null);
  const [plotChart, setPlotChart] = useState(() => {});
  const [geoType, setGeoType] = useState('country');
  const [geoSelected, setGeoSelected] = useState([]);
  const [dataView, setDataView] = useState('percentage');

  const countriesYearData = useAppSelector((state) => state.graph.countriesYearData);
  const regionsYearData = useAppSelector((state) => state.graph.regionsYearData);
  const canGetData = useAppSelector((state) => state.dashboard.canGetData);
  const timeInitial = useAppSelector((state) => state.dashboard.timeInitial);
  const timeFinal = useAppSelector((state) => state.dashboard.timeFinal);
  const organism = useAppSelector((state) => state.dashboard.organism);
  const mapData = useAppSelector((state) => state.map.mapData);
  const mapRegionData = useAppSelector((state) => state.map.mapRegionData);
  const genotypesAndDrugsYearData = useAppSelector(
    (state) => state.graph.genotypesAndDrugsYearData,
  );
  const genotypesForFilter = useAppSelector((state) => state.dashboard.genotypesForFilter);
  const drugClass = useAppSelector((state) => state.graph.drugClass);
  const drugGene = useAppSelector((state) => state.graph.drugGene);
  // const [drugClass, setDrugClass] = useState(getDrugClasses(organism)?.[0] || '');
  // const [drugGene, setDrugGene] = useState('');

  const currentData = useMemo(() => {
    if (geoType === 'country') {
      return countriesYearData?.[drugClass]?.filter((x) => x.totalCount >= 10) || [];
    }
    return regionsYearData?.[drugClass]?.filter((x) => x.totalCount >= 10) || [];
  }, [geoType, regionsYearData, drugClass, countriesYearData]);

  useEffect(() => {
    setCurrentTooltip(null);
  }, [currentData]);

  useEffect(() => {
    dispatch(setDrugClass(getDrugClasses(organism)?.[0] || ''));
  },[organism])

  const geneOptions = useMemo(() => {
    switch (organism) {
      case 'styphi':
      case 'ngono':
        return Object.keys(Object.values(currentData?.[0]?.['items'] || {})?.[0] || []).filter(
          (key) => !['totalCount', 'resistantCount', 'None'].includes(key),
        );

      case 'kpneumo':
        const genes = [];
        genotypesAndDrugsYearData[drugClass]?.forEach((year) => {
          Object.keys(year).forEach((key) => {
            if (
              ['name', 'totalCount', 'resistantCount', 'None'].includes(key) ||
              genotypesForFilter.includes(key)
            ) {
              return;
            }

            if (!genes.includes(key)) {
              genes.push(key);
            }
          });
        });
        return genes.sort();
      default:
        return [];
    }
  }, [currentData, drugClass, genotypesAndDrugsYearData, genotypesForFilter, organism]);

  useEffect(() => {
    if (geneOptions.length > 0) {
      // setDrugGene(geneOptions[0]);
      dispatch(setDrugGene(geneOptions[0]));
    }
  }, [geneOptions]);

  const geoOptions = useMemo(() => {
    const data = geoType === 'country' ? mapData : mapRegionData;

    return data
      .filter(
        (x) => x.count >= 20 && currentData?.some((item) => item[x.name] && item[x.name] !== 0),
      )
      .map((x) => x.name)
      .sort();
  }, [currentData, geoType, mapData, mapRegionData]);

  useEffect(() => {
    setGeoSelected(
      (geoType === 'country' ? mapData : mapRegionData)
        .slice()
        .sort((a, b) => b.count - a.count)
        .filter((item) => geoOptions.includes(item.name))
        .slice(0, 10)
        .map((item) => item.name),
    );
  }, [mapData, mapRegionData, geoType, geoOptions]);

  const getColor = useCallback(
    (item) => {
      return (
        (geoType === 'country' ? mapData : mapRegionData)?.find((x) => x?.name === item)?.color ||
        lightGrey
      );
    },
    [geoType, mapData, mapRegionData],
  );
  //set coloredOptions variable in the redux store
  // This is used to draw the legend in the Trend Line graph
  useEffect(() => {
    const options = geoOptions.map((name) => ({
      name,
      color: getColor(name),
    }));
    dispatch(setColoredOptions(options));
  }, [geoOptions, getColor]);
  function handleChangeGeoType(event) {
    setCurrentTooltip(null);
    setGeoType(event.target.value);
  }

  function handleChangeGeoSelected({ event = null, all = false }) {
    setCurrentTooltip(null);
    if (!all) {
      const newValue = event.target.value;
      setGeoSelected(newValue);
      return;
    }

    if (geoSelected.length === geoOptions.length) {
      setGeoSelected([]);
      return;
    }

    setGeoSelected(geoOptions.slice());
  }

  function handleChangeDrugClass(event) {
    setCurrentTooltip(null);
    dispatch(setDrugClass(event.target.value));// CHECK
  }

  function handleChangeDrugGene(event) {
    setCurrentTooltip(null);
    dispatch(setDrugGene(event.target.value));
  }

  function handleChangeDataView(event) {
    setDataView(event.target.value);
    setCurrentTooltip(null);
  }

  const geneData = useMemo(() => {
    return currentData.map((item) => {
      const currentItem = { ...item };
      const keys = Object.keys(currentItem).filter(
        (key) => !['items', 'name', 'resistantCount', 'totalCount'].includes(key),
      );

      keys.forEach((key) => {
        const count = currentItem.items[key][drugGene === 'All' ? 'resistantCount' : drugGene] || 0;

        if (dataView === 'percentage') {
          currentItem[key] = Number(((count / item.totalCount) * 100).toFixed(2));
          return;
        }

        currentItem[key] = count;
      });
      return currentItem;
    });
  }, [currentData, dataView, drugGene]);

  function handleClickChart(event) {
    const data = geneData?.find((item) => item.name === event?.activeLabel);

    if (data && data.totalCount > 0 && geoSelected.length > 0) {
      const actualData = structuredClone(data);

      const value = {
        name: actualData.name,
        count: actualData.totalCount,
        drugText: `${drugClass}: ${actualData.resistantCount} (${Number(
          ((actualData.resistantCount / actualData.totalCount) * 100).toFixed(2),
        )}%)`,
        geneText: '',
        geo: [],
      };
      delete actualData.name;
      delete actualData.totalCount;
      delete actualData.resistantCount;

      const geneCount = {};
      Object.keys(actualData).forEach((key) => {
        const count =
          actualData.items[key]?.[drugGene === 'All' ? 'resistantCount' : drugGene] || 0;

        if (drugGene === 'All') {
          geneOptions.forEach((x) => {
            geneCount[x] = (geneCount[x] || 0) + count;
          });
        } else {
          geneCount[drugGene] = (geneCount[drugGene] || 0) + count;
        }

        if (!geoSelected.includes(key)) {
          return;
        }

        if (!count || count === 0) {
          return;
        }

        value.geo.push({
          label: key,
          count,
          percentage: Number(((count / value.count) * 100).toFixed(2)),
          fill: event.activePayload.find((x) => x.name === key).stroke,
        });
        value.geo.sort((a, b) => b.count - a.count);
      });

      const count = geneCount[drugGene] || 0;
      if (drugGene !== 'All') {
        value.geneText = `${drugGene}: ${count} (${Number(
          ((count / value.count) * 100).toFixed(2),
        )}%)`;
      } else {
        value.geneText = geneOptions.map((gene) => {
          const count = geneCount[gene] || 0;
          return `${gene}: ${count} (${Number(((count / value.count) * 100).toFixed(2))}%)`;
        });
      }

      setCurrentTooltip(value);
    } else {
      setCurrentTooltip({
        name: event?.activeLabel,
        count: 'ID',
        geo: [],
      });
    }
  }

  useEffect(() => {
    if (canGetData) {
      const doc = document.getElementById('TL');
      const lines = doc.getElementsByClassName('recharts-line');

      for (let index = 0; index < lines.length; index++) {
        const geo = geoOptions[index];
        const hasValue = geoSelected.includes(geo);
        lines[index].style.display = hasValue ? 'block' : 'none';
      }

      // Get data
      const data = geneData.slice();

      if (data.length > 0) {
        // Add missing years between the select time to show continuous scale
        const allYears = getRange(Number(data[0].name), Number(data[data.length - 1].name))?.map(
          String,
        );
        const years = data.map((x) => x.name);
        const keys = Object.keys(data[0]).filter(
          (key) => !['name', 'resistantCount', 'totalCount', 'items'].includes(key),
        );

        allYears.forEach((year) => {
          if (!years.includes(year)) {
            data.push({
              name: year,
              totalCount: 0,
              ...Object.fromEntries(keys.map((key) => [key, 0])),
            });
          }
        });

        data.sort((a, b) => a.name.toString().localeCompare(b.name).toString());
      }

      setPlotChart(() => {
        return (
          <ResponsiveContainer width="100%">
            <LineChart
              data={data}
              cursor={isTouchDevice() ? 'default' : 'pointer'}
              onClick={handleClickChart}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                tickCount={20}
                allowDecimals={false}
                padding={{ left: 20, right: 20 }}
                dataKey="name"
                interval={'preserveStartEnd'}
                tick={{ fontSize: 14 }}
              />
              <YAxis
                tickCount={6}
                padding={{ top: 20, bottom: 20 }}
                allowDecimals={false}
                domain={
                  dataView === 'percentage'
                    ? [0, 100]
                    : [
                        (dataMin) => dataMin,
                        (dataMax) => {
                          const multiple = dataMax < 100 ? 25 : 50;
                          return Math.ceil(dataMax / multiple) * multiple;
                        },
                      ]
                }
              >
                <Label angle={-90} position="insideLeft" className={classes.graphLabel}>
                  {`Number of genomes (${organismDrugLabel(organism, drugClass) ?? drugAcronyms[drugClass] ?? drugClass})`}
                </Label>
              </YAxis>
              {currentData?.length > 0 && (
                <Brush dataKey="name" height={20} stroke={'rgb(31, 187, 211)'} />
              )}

              {organism !== 'none' && (
                <Legend
                  content={(props) => {
                    const { payload } = props;
                    return (
                      <div className={classes.legendWrapper}>
                        {payload.map((entry, index) => {
                          const { dataKey, color } = entry;

                          if (!currentData?.length || !geoSelected.includes(dataKey)) return null;

                          return (
                            <div
                              key={`geo-trend-line-legend-${index}`}
                              className={classes.legendItemWrapper}
                            >
                              <Box
                                className={classes.colorCircle}
                                style={{ backgroundColor: color }}
                              />
                              <Typography variant="caption">{dataKey}</Typography>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }}
                />
              )}

              <ChartTooltip
                cursor={{ fill: hoverColor }}
                content={({ payload, active, label }) => {
                  if (payload !== null && active) {
                    return <div className={classes.chartTooltipLabel}>{label}</div>;
                  }
                  return null;
                }}
              />

              {geoOptions.map((option, index) => (
                <Line
                  key={`geo-trend-line-${index}`}
                  dataKey={option}
                  strokeWidth={2}
                  stroke={getColor(option)}
                  connectNulls
                  type="monotone"
                  activeDot={timeInitial === timeFinal ? true : false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        );
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geneData, geoSelected]);

  return (
    <CardContent className={classes.trendLineGraph}>
      <div className={classes.graphWrapper}>
        <div className={classes.graph} id="TL">
          {plotChart}
        </div>
        <div className={classes.tooltipWrapper}>
          {currentTooltip ? (
            <div className={classes.tooltip}>
              <div className={classes.tooltipTitle}>
                <Typography fontSize="15px" fontWeight="600">
                  {currentTooltip.name}
                </Typography>
                {currentTooltip.count !== 'ID' && (
                  <Typography fontSize="13px">{'N = ' + currentTooltip.count}</Typography>
                )}
              </div>
              <div className={classes.tooltipInfo}>
                <Typography fontWeight={400} variant="subtitle2">
                  {currentTooltip.count !== 'ID' ? currentTooltip.drugText : drugClass}
                </Typography>
                <Typography variant="subtitle2">
                  {currentTooltip.count !== 'ID'
                    ? drugGene === 'All'
                      ? currentTooltip.geneText.map((x) => <div>{x}</div>)
                      : currentTooltip.geneText
                    : drugGene}
                </Typography>
              </div>
              {currentTooltip?.geo.length > 0 ? (
                <div className={classes.tooltipContent}>
                  {currentTooltip?.geo.map((item, index) => {
                    const itemLabel = item.label;

                    return (
                      <div key={`tooltip-content-${index}`} className={classes.tooltipItemWrapper}>
                        <Box
                          className={classes.tooltipItemBox}
                          style={{
                            backgroundColor: item.fill,
                          }}
                        />
                        <div className={classes.tooltipItemStats}>
                          <Typography fontSize="11px" fontWeight="500" noWrap sx={{ flex: 1, minWidth: 0 }}>
                            {itemLabel}
                          </Typography>
                          <Typography fontSize="11px" noWrap sx={{ whiteSpace: 'nowrap' }}>{`N=${item.count}`}</Typography>
                          <Typography fontSize="11px" sx={{ whiteSpace: 'nowrap' }}>{`${item.percentage}%`}</Typography>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : currentTooltip.count === 'ID' ? (
                <div className={classes.insufficientData}>Insufficient data</div>
              ) : (
                <Typography className={classes.noData}>{t('common.noDataToShow')}</Typography>
              )}
            </div>
          ) : (
            <div className={classes.noYearSelected}>{t('common.noYearSelected')}</div>
          )}
        </div>
      </div>
      {showFilter && (
        <Box className={classes.floatingFilter}>
          <Card elevation={3}>
            <CardContent>
              <PlottingOptionsHeader onClose={() => setShowFilter(false)} className={classes.titleWrapper} />
              <div className={classes.selectsWrapper}>
                <div className={classes.selectPreWrapper}>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">Select drug/class</Typography>
                    </div>
                    <Select
                      value={drugClass}
                      onChange={handleChangeDrugClass}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{ classes: { list: classes.selectMenu } }}
                      disabled={organism === 'none'}
                    >
                      {getDrugClasses(organism).map((option, index) => {
                        return (
                          <MenuItem key={index + 'trend-line-drug-classes'} value={option}>
                            {option === 'Ciprofloxacin NS'
                              ? 'Ciprofloxacin'
                              : organismDrugLabel(organism, option) || drugAcronymsOpposite[option] || option}
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">Select gene</Typography>
                    </div>
                    <Select
                      value={drugGene}
                      onChange={handleChangeDrugGene}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{ classes: { list: classes.selectMenu } }}
                      disabled={organism === 'none'}
                    >
                      <MenuItem value="All">All genes</MenuItem>
                      {geneOptions.map((option, index) => {
                        return (
                          <MenuItem key={index + 'trend-line-genes'} value={option}>
                            {option}
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">View Type</Typography>
                    </div>
                    <Select
                      value={geoType}
                      onChange={handleChangeGeoType}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{ classes: { list: classes.selectMenu } }}
                      disabled={organism === 'none'}
                    >
                      <MenuItem value="country">Countries</MenuItem>
                      <MenuItem value="region">Regions</MenuItem>
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">{t('common.selectCountriesRegionsDisplay')}</Typography>
                      <Tooltip
                        title="Navigate by typing the first letter of the country/region. The data is only shown for years with N≥10 genomes. When the data is insufficient per year to calculate annual info, there are no data points to show."
                        placement="top"
                      >
                        <InfoOutlined
                          color="action"
                          fontSize="small"
                          className={classes.labelTooltipIcon}
                        />
                      </Tooltip>
                    </div>
                    <Select
                      multiple
                      value={geoSelected}
                      onChange={(event) => handleChangeGeoSelected({ event })}
                      displayEmpty
                      disabled={organism === 'none'}
                      endAdornment={
                        <Button
                          variant="outlined"
                          className={classes.selectButton}
                          onClick={() => handleChangeGeoSelected({ all: true })}
                          disabled={organism === 'none'}
                          color={geoSelected.length === geoOptions.length ? 'error' : 'primary'}
                        >
                          {geoSelected.length === geoOptions.length ? t('common.clearAll') : t('common.selectAll')}
                        </Button>
                      }
                      inputProps={{ className: classes.multipleSelectInput }}
                      MenuProps={{
                        classes: { paper: classes.menuPaper, list: classes.selectMenu },
                      }}
                      renderValue={(selected) => (
                        <div>{t('common.selectedOfTotal', { selected: selected.length, total: geoOptions.length })}</div>
                      )}
                    >
                      {geoOptions.map((option, index) => (
                        <MenuItem key={`geo-x-axis-option-${index}`} value={option}>
                          <Checkbox checked={geoSelected.indexOf(option) > -1} />
                          <ListItemText primary={option} />
                        </MenuItem>
                      ))}
                    </Select>
                  </div>
                  <div className={classes.selectWrapper}>
                    <div className={classes.labelWrapper}>
                      <Typography variant="caption">Data view</Typography>
                    </div>
                    <Select
                      value={dataView}
                      onChange={handleChangeDataView}
                      inputProps={{ className: classes.selectInput }}
                      MenuProps={{ classes: { list: classes.selectMenu } }}
                      disabled={organism === 'none'}
                    >
                      {dataViewOptions.map((option, index) => {
                        return (
                          <MenuItem key={index + 'distribution-dataview'} value={option.value}>
                            {option.label}
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </Box>
      )}
    </CardContent>
  );
};
