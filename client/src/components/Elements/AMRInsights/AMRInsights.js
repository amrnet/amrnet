import { Edit, ExpandLess, ExpandMore, TipsAndUpdates } from '@mui/icons-material';
import {
  Box,
  Card,
  CardActions,
  Collapse,
  IconButton,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../../../stores/hooks';
import { setCollapse } from '../../../stores/slices/graphSlice';
import { isTouchDevice } from '../../../util/isTouchDevice';
import { ChartErrorBoundary } from '../Graphs/../Shared/ChartErrorBoundary';
import { InsightsActions } from './InsightsActions';
import { ATBCorrelationGraph } from '../Graphs/ATBCorrelationGraph';
import { DataAvailabilityGraph } from '../Graphs/DataAvailabilityGraph';
import { GeneMapGraph } from '../Graphs/GeneMapGraph';
import { GenomicVsPhenotypicGraph } from '../Graphs/GenomicVsPhenotypicGraph';
import { LINcodeGenotypeGraph } from '../Graphs/LINcodeGenotypeGraph';
import { StratifiedResistanceGraph } from '../Graphs/StratifiedResistanceGraph';
import { useStyles } from './AMRInsightsMUI';

// NOTE: AMR Co-occurrence was moved to the Summary Plots section (it is a
// genome-only plot, not a genomic-vs-other-data comparison). See graphCards.js
// id 'COO'.
//
// 'Data availability' comes first deliberately. The comparison plots that
// follow it only mean something where all three data streams exist for the
// same country in the same year, and for most organisms and most countries
// they do not. Opening on the gap states that up front, so a reader meets the
// comparisons already knowing what they rest on.
// Organisms EnteroBase assigns LIN codes for; the LINcode_* fields exist only
// for these (see routes/api/api.js).
const LINCODE_ORGANISMS = ['ecoli', 'decoli', 'shige'];

const TABS = [
  {
    labelKey: 'amrInsights.tabs.dataAvailability',
    value: 'DAV',
    component: <DataAvailabilityGraph />,
    onlyFor: null,
    hasFilter: true,
  },
  {
    labelKey: 'amrInsights.tabs.genomicVsPhenotypic',
    value: 'GVP',
    component: <GenomicVsPhenotypicGraph />,
    onlyFor: null,
    hasFilter: true,
  },
  {
    labelKey: 'amrInsights.tabs.atbCorrelation',
    value: 'ATB',
    component: <ATBCorrelationGraph />,
    onlyFor: null,
    hasFilter: true,
  },
  {
    labelKey: 'amrInsights.tabs.geneMap',
    value: 'GMP',
    component: <GeneMapGraph />,
    onlyFor: [],
    hasFilter: false,
  },
  // The two LIN code plots. EnteroBase only assigns LIN codes for ecoli,
  // decoli and shige, so they are hidden elsewhere — the LINcode_* fields are
  // absent for every other organism and both plots would render empty.
  //
  // hasFilter is false because neither reads the shared plotting-options
  // panel: each carries its own selectors in the card. They do follow the
  // Global Filters, which is what rawOrganismData holds.
  {
    labelKey: 'amrInsights.tabs.linCode',
    value: 'LIN',
    component: <StratifiedResistanceGraph mode="lin" />,
    onlyFor: LINCODE_ORGANISMS,
    hasFilter: false,
  },
  {
    labelKey: 'amrInsights.tabs.linGenotype',
    value: 'LGT',
    component: <LINcodeGenotypeGraph />,
    onlyFor: LINCODE_ORGANISMS,
    hasFilter: false,
  },
];

export const AMRInsights = () => {
  const classes = useStyles();
  const matches500 = useMediaQuery('(max-width:500px)');
  const editButtonRef = useRef(null);
  const [currentTab, setCurrentTab] = useState('DAV');
  const [showFilter, setShowFilter] = useState(!matches500);
  const { t } = useTranslation();

  const dispatch = useAppDispatch();
  const collapses = useAppSelector(state => state.graph.collapses);
  const organism = useAppSelector(state => state.dashboard.organism);
  const loadingData = useAppSelector(state => state.dashboard.loadingData);
  const loadingMap = useAppSelector(state => state.map.loadingMap);
  const actualTimeInitial = useAppSelector(state => state.dashboard.actualTimeInitial);
  const actualTimeFinal = useAppSelector(state => state.dashboard.actualTimeFinal);

  const showFilterFull = useMemo(() => {
    return !!(collapses['insights'] ?? false) && showFilter && !loadingData && !loadingMap;
  }, [collapses, loadingData, loadingMap, showFilter]);

  const filteredTabs = useMemo(() => {
    return TABS.filter(tab => tab.onlyFor === null || tab.onlyFor.includes(organism));
  }, [organism]);

  // Reset to first visible tab when organism changes and current tab is no longer visible
  useEffect(() => {
    if (!filteredTabs.find(tab => tab.value === currentTab)) {
      setCurrentTab(filteredTabs[0]?.value ?? 'DAV');
    }
  }, [filteredTabs, currentTab]);

  function handleExpandClick() {
    dispatch(setCollapse({ key: 'insights', value: !(collapses['insights'] ?? false) }));
  }

  function handleChangeTab(_, newValue) {
    setCurrentTab(newValue);
  }

  function handleClickFilter(event) {
    event.stopPropagation();
    setShowFilter(!showFilter);
  }

  // Get current tab label for sharing
  const currentTabConfig = filteredTabs.find(tab => tab.value === currentTab);
  const currentTabLabel = currentTabConfig ? t(currentTabConfig.labelKey) : 'AMR Insights';

  // Build CSV data from available Redux data based on current tab
  const drugsYearData = useAppSelector(state => state.graph.drugsYearData);
  const drugsCountriesData = useAppSelector(state => state.graph.drugsCountriesData);
  const rawOrganismData = useAppSelector(state => state.graph.rawOrganismData);

  const csvData = useMemo(() => {
    switch (currentTab) {
      case 'COO': // Co-occurrence — export drugsYearData
        return Array.isArray(drugsYearData) ? drugsYearData : [];
      case 'DAV': // Data availability — export the raw country/year rows the gap map is built from
        return Array.isArray(rawOrganismData)
          ? rawOrganismData.map(row => ({ COUNTRY_ONLY: row.COUNTRY_ONLY, DATE: row.DATE }))
          : [];
      case 'ATB': // ATB correlation — export drugsCountriesData for first available drug
      case 'GVP': { // Genomic vs Phenotypic
        if (!drugsCountriesData || typeof drugsCountriesData !== 'object') return [];
        const firstKey = Object.keys(drugsCountriesData)[0];
        return Array.isArray(drugsCountriesData[firstKey]) ? drugsCountriesData[firstKey] : [];
      }
      case 'GMP': // Gene map — export raw kpneumo data with gene fields
        return Array.isArray(rawOrganismData) ? rawOrganismData.slice(0, 5000) : []; // Cap at 5k rows for CSV
      case 'LIN': // LIN code lineages — the LINcode levels the bars are grouped by
        return Array.isArray(rawOrganismData)
          ? rawOrganismData.map(row => ({
              COUNTRY_ONLY: row.COUNTRY_ONLY,
              DATE: row.DATE,
              LINcode_3: row.LINcode_3,
              LINcode_5: row.LINcode_5,
              LINcode_7: row.LINcode_7,
              LINcode_9: row.LINcode_9,
              LINcode_11: row.LINcode_11,
            }))
          : [];
      case 'LGT': // LINcode x Genotype — the two axes of the heatmap
        return Array.isArray(rawOrganismData)
          ? rawOrganismData.map(row => ({
              COUNTRY_ONLY: row.COUNTRY_ONLY,
              DATE: row.DATE,
              LINcode_3: row.LINcode_3,
              LINcode_5: row.LINcode_5,
              LINcode_7: row.LINcode_7,
              LINcode_9: row.LINcode_9,
              LINcode_11: row.LINcode_11,
              GENOTYPE: row.GENOTYPE,
              Pathovar: row.Pathovar,
            }))
          : [];
      default:
        return [];
    }
  }, [currentTab, drugsYearData, drugsCountriesData, rawOrganismData]);

  if (organism === 'none') return null;

  const isExpanded = collapses['insights'] ?? false;

  return (
    <div className={classes.cardsWrapper}>
      <Card className={classes.card}>
        <CardActions
          disableSpacing
          className={classes.cardActions}
          onClick={handleExpandClick}
          style={{ cursor: isTouchDevice() ? 'default' : 'pointer' }}
          sx={{ padding: isExpanded ? '16px 16px 0px !important' : '16px !important' }}
        >
          <div className={classes.titleWrapper}>
            <TipsAndUpdates color="primary" sx={{ marginRight: '8px' }} />
            <div className={classes.title}>
              <Typography fontSize="18px" fontWeight="500">
                {t('amrInsights.title')}
              </Typography>
              {isExpanded && (
                <Typography fontSize="10px" component="span">
                  <div>
                    {t('continentGraphs.restrictedData', {
                      start: actualTimeInitial,
                      end: actualTimeFinal,
                      dataset: '',
                    })}
                  </div>
                </Typography>
              )}
            </div>
            {isExpanded && currentTabConfig?.hasFilter && (
              <Tooltip title="Edit plotting options" placement="top">
                <IconButton
                  ref={editButtonRef}
                  size="small"
                  color={showFilter ? 'primary' : 'default'}
                  onClick={e => { e.stopPropagation(); handleClickFilter(e); }}
                  sx={{ borderRadius: '50%' }}
                >
                  <Edit fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </div>
          <div className={classes.actionsWrapper}>
            {isExpanded && (
              <InsightsActions
                csvData={csvData}
                csvFilename={`AMRnet_${organism}_${currentTab}`}
                pngElementId="amr-insights-content"
                pngFilename={`AMRnet_${organism}_${currentTabLabel}`}
                organism={organism}
                currentTab={currentTab}
                tabLabel={currentTabLabel}
              />
            )}
            <IconButton>{isExpanded ? <ExpandLess /> : <ExpandMore />}</IconButton>
          </div>
        </CardActions>

        {isExpanded && (
          <Tabs value={currentTab} onChange={handleChangeTab} variant="fullWidth">
            {filteredTabs.map((tab, i) => (
              <Tab key={`insights-tab-${i}`} label={t(tab.labelKey)} value={tab.value} sx={{ flexGrow: 1 }} />
            ))}
          </Tabs>
        )}

        <Collapse in={isExpanded} timeout="auto">
          <Box id="amr-insights-content" className={classes.boxWrapper}>
            {/* Every tab stays mounted so a chart keeps its state and does not
                refetch on each switch. The inactive ones are stacked under the
                active one, which means they must be properly inert: z-index
                alone leaves them painted through a transparent parent, keeps
                them clickable where the active tab does not cover them, and
                lets a select opened in one render its menu in a portal on
                body, floating over whichever tab is actually on screen.
                visibility:hidden and pointer-events:none stop all three, and
                aria-hidden keeps them out of the accessibility tree. */}
            {filteredTabs.map(card => {
              const isActive = currentTab === card.value;
              return (
              <Box
                key={`insights-card-${card.value}`}
                id={`amr-insights-${card.value}`}
                aria-hidden={!isActive}
                sx={{
                  position: isActive ? 'relative' : 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  visibility: isActive ? 'visible' : 'hidden',
                  pointerEvents: isActive ? 'auto' : 'none',
                }}
                zIndex={isActive ? 1 : -100}
              >
                <ChartErrorBoundary label={`AMRInsights:${card.value}:${card.component.type?.name || 'Tab'}`}>
                  {cloneElement(card.component, {
                    showFilter: isActive && showFilterFull,
                    setShowFilter,
                    filterButtonRef: editButtonRef,
                  })}
                </ChartErrorBoundary>
              </Box>
              );
            })}
          </Box>
        </Collapse>
      </Card>
    </div>
  );
};
