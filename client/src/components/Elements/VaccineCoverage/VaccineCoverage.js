import { Edit, ExpandLess, ExpandMore, Vaccines } from '@mui/icons-material';
import { Box, Card, CardActions, Collapse, IconButton, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { cloneElement, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../../../stores/hooks';
import { setCollapse } from '../../../stores/slices/graphSlice';
import { isTouchDevice } from '../../../util/isTouchDevice';
import { KOVaccineCoverageGraph } from '../Graphs/KOVaccineCoverageGraph';
import { SerotypeVaccineCoverageGraph } from '../Graphs/SerotypeVaccineCoverageGraph';
import { ChartErrorBoundary } from '../Shared/ChartErrorBoundary';
import { CitationTooltip } from '../Shared/CitationTooltip';
import { InsightsActions } from '../AMRInsights/InsightsActions';
import { useStyles } from './VaccineCoverageMUI';

/**
 * 'AMR Vaccine' — vaccine coverage of the circulating population, and how
 * coverage interacts with resistance.
 *
 * One organism, one view: S. pneumoniae uses PCV serotypes, K. pneumoniae uses
 * O-antigen serogroups. Organisms without a vaccine framing do not render the
 * card at all.
 */
const VIEWS = {
  strepneumo: {
    component: <SerotypeVaccineCoverageGraph />,
    subtitleKey: 'vaccineCoverage.subtitleSP',
    citation: 'pcvWho',
  },
  kpneumo: {
    component: <KOVaccineCoverageGraph />,
    subtitleKey: 'vaccineCoverage.subtitleKP',
    citation: 'oNomenclature',
  },
};

export const VaccineCoverage = () => {
  const classes = useStyles();
  const matches500 = useMediaQuery('(max-width:500px)');
  const editButtonRef = useRef(null);
  const [showFilter, setShowFilter] = useState(!matches500);
  const { t } = useTranslation();

  const dispatch = useAppDispatch();
  const collapses = useAppSelector(state => state.graph.collapses);
  const organism = useAppSelector(state => state.dashboard.organism);
  const loadingData = useAppSelector(state => state.dashboard.loadingData);
  const loadingMap = useAppSelector(state => state.map.loadingMap);
  const actualTimeInitial = useAppSelector(state => state.dashboard.actualTimeInitial);
  const actualTimeFinal = useAppSelector(state => state.dashboard.actualTimeFinal);
  const rawOrganismData = useAppSelector(state => state.graph.rawOrganismData);

  const isExpanded = collapses['vaccine'] ?? false;

  const showFilterFull = useMemo(() => {
    return isExpanded && showFilter && !loadingData && !loadingMap;
  }, [isExpanded, showFilter, loadingData, loadingMap]);

  const view = VIEWS[organism];

  const csvData = useMemo(() => {
    if (!Array.isArray(rawOrganismData)) return [];
    return rawOrganismData.slice(0, 5000);
  }, [rawOrganismData]);

  function handleExpandClick() {
    dispatch(setCollapse({ key: 'vaccine', value: !isExpanded }));
  }

  if (!view) return null;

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
            <Vaccines color="primary" sx={{ marginRight: '8px' }} />
            <div className={classes.title}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Typography fontSize="18px" fontWeight="500">
                  {t('vaccineCoverage.title')}
                </Typography>
                <Box onClick={event => event.stopPropagation()} sx={{ display: 'flex' }}>
                  <CitationTooltip reference={view.citation} extra={t(view.subtitleKey)} />
                </Box>
              </Box>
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
            {isExpanded && (
              <Tooltip
                title={t(
                  showFilter
                    ? 'dashboard.filters.plotOptions.hideTooltip'
                    : 'dashboard.filters.plotOptions.showTooltip',
                )}
                placement="top"
              >
                <IconButton
                  ref={editButtonRef}
                  size="small"
                  color={showFilter ? 'primary' : 'default'}
                  onClick={event => {
                    event.stopPropagation();
                    setShowFilter(!showFilter);
                  }}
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
                csvFilename={`AMRnet_${organism}_vaccine_coverage`}
                pngElementId="amr-vaccine-content"
                pngFilename={`AMRnet_${organism}_vaccine_coverage`}
                organism={organism}
                currentTab="VAC"
                tabLabel={t('vaccineCoverage.title')}
              />
            )}
            <IconButton>{isExpanded ? <ExpandLess /> : <ExpandMore />}</IconButton>
          </div>
        </CardActions>

        <Collapse in={isExpanded} timeout="auto">
          <Box id="amr-vaccine-content" className={classes.boxWrapper}>
            <ChartErrorBoundary label={`VaccineCoverage:${organism}`}>
              {cloneElement(view.component, {
                showFilter: showFilterFull,
                setShowFilter,
                filterButtonRef: editButtonRef,
              })}
            </ChartErrorBoundary>
          </Box>
        </Collapse>
      </Card>
    </div>
  );
};
