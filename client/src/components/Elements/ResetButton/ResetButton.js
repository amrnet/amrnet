import { Api, GitHub, RestartAlt } from '@mui/icons-material';
import { Fab, IconButton, Tooltip, useMediaQuery } from '@mui/material';
// import { useIndexedDB } from '../../../context/IndexedDBContext';
import { useAppDispatch, useAppSelector } from '../../../stores/hooks';
import {
  setActualCountry,
  setActualRegion,
  setActualTimeFinal,
  setActualTimeInitial,
  setCanFilterData,
  setCanGetData,
  setFrequenciesGraphSelectedGenotypes,
  setGenotypesForFilterSelected,
  setGenotypesForFilterSelectedRD,
  setKOForFilterSelected,
  setSelectedLineages,
} from '../../../stores/slices/dashboardSlice';
import {
  setBubbleHeatmapGraphVariable,
  setBubbleKOHeatmapGraphVariable,
  setBubbleKOYAxisType,
  setBubbleMarkersHeatmapGraphVariable,
  setBubbleMarkersYAxisType,
  setConvergenceColourPallete,
  setConvergenceColourVariable,
  setConvergenceGroupVariable,
  setCurrentSliderValue,
  setCurrentSliderValueCM,
  setCurrentSliderValueKOT,
  setCurrentSliderValueKP_GE,
  setCurrentSliderValueKP_GT,
  setCurrentSliderValueRD,
  // setCustomDropdownMapViewNG,
  setDeterminantsGraphDrugClass,
  setDeterminantsGraphView,
  setDistributionGraphVariable,
  setDistributionGraphView,
  setDrugResistanceGraphView,
  setFrequenciesGraphView,
  setKODiversityGraphView,
  setKOTrendsGraphPlotOption,
  setKOTrendsGraphView,
  // setNgmastDrugsData,
  setResetBool,
  setTrendsGraphDrugClass,
  setTrendsGraphView,
  setPrevalenceMapViewOptionsSelected,
} from '../../../stores/slices/graphSlice';
import { setDataset, setDatasetKP, setDatasetSA, setMapView, setPosition } from '../../../stores/slices/mapSlice';
import {
  defaultDrugsForDrugResistanceGraphNG,
  defaultDrugsForDrugResistanceGraphSA,
  defaultDrugsForDrugResistanceGraphST,
  defaultPrevalenceDrugsFor,
  drugsECOLI,
  drugsKP,
  drugsSP,
  markersDrugsKP,
} from '../../../util/drugs';
// import { getNgmastData } from '../../Dashboard/filters';
import { useTranslation } from 'react-i18next';
import { useStyles } from './ResetButtonMUI';
import { SwitchColour } from '../SwitchColour/SwitchColour';

export const ResetButton = () => {
  const classes = useStyles();
  const { t } = useTranslation();
  // const { getItems } = useIndexedDB();
  const matches500 = useMediaQuery('(max-width: 500px)');

  const dispatch = useAppDispatch();
  // const timeInitial = useAppSelector(state => state.dashboard.timeInitial);
  // const timeFinal = useAppSelector(state => state.dashboard.timeFinal);
  const organism = useAppSelector(state => state.dashboard.organism);
  const pathovar = useAppSelector(state => state.dashboard.pathovar);
  // const ngmast = useAppSelector(state => state.graph.NGMAST);
  const maxSliderValueRD = useAppSelector(state => state.graph.maxSliderValueRD);
  const loadingData = useAppSelector(state => state.dashboard.loadingData);
  const loadingMap = useAppSelector(state => state.map.loadingMap);
  const yearsCompleteListToShowInGlobalFilter = useAppSelector(
    state => state.dashboard.yearsCompleteListToShowInGlobalFilter,
  );
  const uniqueGenotypes = useAppSelector(state => state.dashboard.uniqueGenotypes);

  async function handleClick() {
    dispatch(setResetBool(true));
    dispatch(setCanGetData(false));

    dispatch(setDataset('All'));
    dispatch(setDatasetKP('All'));
    dispatch(setDatasetSA('All'));
    dispatch(setActualTimeInitial(yearsCompleteListToShowInGlobalFilter[0]));
    dispatch(
      setActualTimeFinal(yearsCompleteListToShowInGlobalFilter[yearsCompleteListToShowInGlobalFilter.length - 1]),
    );
    dispatch(setPosition({ coordinates: [0, 0], zoom: 1 }));
    dispatch(setActualRegion('All'));
    dispatch(setActualCountry('All'));

    // The per-plot selections. Reset restored the global filters and the graph
    // view options but never these, so a genotype or K/O locus chosen inside a
    // plot survived the reset and the dashboard came back still filtered —
    // which reads as the button not working. They all start empty.
    dispatch(setGenotypesForFilterSelected([]));
    dispatch(setGenotypesForFilterSelectedRD([]));
    dispatch(setKOForFilterSelected([]));
    // Not empty: the frequencies plot opens on the ten commonest genotypes, and
    // dashboardSlice only refills an empty selection when it next receives the
    // genotype list. Setting the ten here does not wait for that, so the plot
    // comes back populated instead of blank.
    dispatch(setFrequenciesGraphSelectedGenotypes((uniqueGenotypes || []).slice(0, 10)));

    // const storeData = await getItems(organism);
    // const ngmastData = getNgmastData({ data: storeData, ngmast, organism });

    if (organism === 'styphi') {
      dispatch(setMapView('Resistance prevalence'));
      dispatch(setDeterminantsGraphDrugClass('Ciprofloxacin'));
      dispatch(setDrugResistanceGraphView(defaultDrugsForDrugResistanceGraphST));
      dispatch(setCurrentSliderValue(20)); // to reset the genotype trend slider value for styphi
      dispatch(setMapView('Resistance prevalence'));
      // dispatch(setDrugResistanceGraphView(defaultDrugsForDrugResistanceGraphNG));
      // dispatch(setDeterminantsGraphDrugClass('Azithromycin'));
      // dispatch(setTrendsGraphDrugClass('Azithromycin'));
      dispatch(setTrendsGraphView('percentage'));
      dispatch(setConvergenceColourPallete({}));
      dispatch(setBubbleMarkersYAxisType('Ciprofloxacin'));
      // dispatch(setNgmastDrugsData(ngmastData.ngmastDrugData));
      // dispatch(setCustomDropdownMapViewNG(ngmastData.ngmastDrugData.slice(0, 1).map(x => x.name)));
    } else {
      dispatch(setMapView('Resistance prevalence'));
      dispatch(setDrugResistanceGraphView(drugsKP));
      dispatch(setDeterminantsGraphDrugClass('Carbapenems'));
      dispatch(setTrendsGraphDrugClass('ESBL'));
      dispatch(setTrendsGraphView('percentage'));
      dispatch(setKODiversityGraphView('K_locus'));
      dispatch(setConvergenceGroupVariable('Sublineage'));
      dispatch(setConvergenceColourVariable('Sublineage'));
      dispatch(setConvergenceColourPallete({}));
      dispatch(setCurrentSliderValueCM(20));
      dispatch(setCurrentSliderValue(20));
      dispatch(setCurrentSliderValueKOT(20));
      dispatch(setCurrentSliderValueKP_GT(20));
      dispatch(setCurrentSliderValueKP_GE(20));
      dispatch(setBubbleMarkersYAxisType(markersDrugsKP[0]));
    }
    if (['shige', 'decoli', 'sentericaints'].includes(organism)) {
      dispatch(setSelectedLineages(pathovar));
    }
    if (['shige', 'decoli', 'sentericaints', 'ecoli', 'senterica'].includes(organism)) {
      dispatch(setDrugResistanceGraphView(drugsECOLI));
      dispatch(setDeterminantsGraphDrugClass('Aminoglycosides'));
    }
    if (['decoli', 'ecoli', 'shige'].includes(organism)) {
      dispatch(setDrugResistanceGraphView(drugsECOLI));
    }

    // Reset put the map back to 'Resistance prevalence' without saying which
    // drug. Where the view was already on it, nothing downstream re-applied a
    // default, so the selector came back empty and the map blank.
    dispatch(setPrevalenceMapViewOptionsSelected(defaultPrevalenceDrugsFor(organism)));

    dispatch(setFrequenciesGraphView('percentage'));
    dispatch(setDeterminantsGraphView('percentage'));
    dispatch(setDistributionGraphView('percentage'));
    dispatch(setKOTrendsGraphView('percentage'));
    dispatch(setKOTrendsGraphPlotOption('O_locus'));
    dispatch(setDistributionGraphVariable('GENOTYPE'));
    dispatch(setBubbleHeatmapGraphVariable('GENOTYPE'));
    dispatch(setBubbleKOHeatmapGraphVariable('GENOTYPE'));
    dispatch(setBubbleKOYAxisType('O_locus'));
    dispatch(setBubbleMarkersHeatmapGraphVariable('GENOTYPE'));

    if (organism === 'ngono') {
      dispatch(setCurrentSliderValueRD(maxSliderValueRD));
      dispatch(setDrugResistanceGraphView(defaultDrugsForDrugResistanceGraphNG));
      dispatch(setTrendsGraphDrugClass('Azithromycin'));
      dispatch(setDeterminantsGraphDrugClass('Azithromycin'));
    }
    if (organism === 'saureus') {
      dispatch(setDrugResistanceGraphView(defaultDrugsForDrugResistanceGraphSA));
      dispatch(setDeterminantsGraphDrugClass('Methicillin'));
      dispatch(setTrendsGraphDrugClass('Methicillin'));
      dispatch(setBubbleMarkersYAxisType('Methicillin'));
    }
    if (organism === 'strepneumo') {
      dispatch(setDrugResistanceGraphView(drugsSP));
    }
    dispatch(setCurrentSliderValueRD(20));
    dispatch(setCanGetData(true));
    dispatch(setCanFilterData(true));
  }

  if (organism === 'none' || loadingData || loadingMap) {
    return <></>;
  }

  return (
    <div className={classes.resetButton}>
      <Tooltip title="APIs (api.amrnet.org)" placement="left">
        <span>
          <IconButton
            href="https://api.amrnet.org"
            target="_blank"
            disabled={organism === 'none' || loadingData || loadingMap}
            sx={{ padding: 0 }}
          >
            <Api sx={{ color: '#000', fontSize: '32px' }} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t('common.github')} placement="left">
        <span>
          <IconButton
            href="https://github.com/amrnet/amrnet"
            target="_blank"
            disabled={organism === 'none' || loadingData || loadingMap}
            sx={{ padding: 0 }}
          >
            <GitHub sx={{ color: '#000', fontSize: '32px' }} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t('common.reset')} placement="left">
        <span>
          <Fab
            color="primary"
            size={matches500 ? 'medium' : 'large'}
            onClick={handleClick}
            disabled={organism === 'none' || loadingData || loadingMap}
          >
            <RestartAlt sx={{ color: '#fff' }} />
          </Fab>
        </span>
      </Tooltip>
    </div>
  );
};
