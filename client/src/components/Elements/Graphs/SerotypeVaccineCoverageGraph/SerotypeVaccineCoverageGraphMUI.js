import { makeStyles } from '@mui/styles';

const useStyles = makeStyles((_theme) => ({
  serotypeResistanceGraph: {
    display: 'flex',
    flexDirection: 'column',
    borderTop: '1px solid rgba(0, 0, 0, 0.12)',
  },
  graphWrapper: {
    paddingTop: '16px',
    display: 'flex',
    flexDirection: 'row',
    gap: '16px',

    '@media (max-width: 1000px)': {
      flexDirection: 'column',
    },
  },
  heatmapArea: {
    flex: 1,
    overflowX: 'auto',
    overflowY: 'auto',
    maxHeight: '550px',
  },
  rightSide: {
    display: 'flex',
    flexDirection: 'column',
    width: '250px',
    minWidth: '250px',
    rowGap: '8px',

    '@media (max-width: 1000px)': {
      width: '100%',
      minWidth: 'unset',
    },
  },
  headerRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    borderBottom: '1px solid #ddd',
    paddingBottom: '4px',
    marginBottom: '2px',
    position: 'sticky',
    top: 0,
    backgroundColor: '#fff',
    zIndex: 1,
  },
  serotypeLabel: {
    width: '100px',
    minWidth: '100px',
    paddingRight: '8px',
    textAlign: 'right',
    flexShrink: 0,
  },
  drugLabel: {
    flex: '1 1 0',
    minWidth: 0,
    textAlign: 'center',
  },
  dataRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    '&:hover': {
      backgroundColor: 'rgba(0,0,0,0.03)',
    },
  },
  // The per-drug totals row at the foot of the serotype x resistance matrix.
  // Sticky to the bottom of the scroll area, mirroring the sticky header, so
  // the totals stay readable however far down the matrix you are.
  totalRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    borderTop: '2px solid #999',
    marginTop: '4px',
    paddingTop: '3px',
    position: 'sticky',
    bottom: 0,
    backgroundColor: '#fff',
    zIndex: 1,
  },
  cell: {
    flex: '1 1 0',
    minWidth: 0,
    height: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 0.5px',
    borderRadius: '2px',
    cursor: 'pointer',
    '&:hover': {
      opacity: 0.8,
      outline: '1px solid #333',
    },
  },
  legendBar: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 0',
  },
  legendGradient: {
    width: '160px',
    height: '14px',
    borderRadius: '2px',
    border: '1px solid #ccc',
  },
  tooltipWrapper: {
    borderRadius: '6px',
    backgroundColor: '#E5E5E5',
    overflowY: 'auto',
    padding: '12px',
    height: '100%',
  },
  noSelection: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    height: '120px',
  },
  controlsRow: {
    display: 'flex',
    gap: '16px',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    paddingTop: '8px',
  },
  // ── Floating plotting-options panel (matches DrugResistanceGraph pattern) ──
  floatingFilter: {
    position: 'absolute',
    top: 16,
    right: -(280 + 16),
    width: '280px',
    zIndex: 1,

    '@media (max-width: 1900px)': {
      right: 16,
    },
  },
  titleWrapper: {
    paddingBottom: '8px',
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelSelectWrapper: {
    display: 'flex',
    flexDirection: 'column',
    paddingTop: '8px',
  },
  graph: {
    height: '320px',
    width: '100%',

    '& .recharts-surface': {
      overflow: 'visible',
    },
  },
  legendRow: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '12px',
    paddingTop: '8px',
  },
  legendItem: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: '4px',
  },
  legendBox: {
    height: '10px',
    width: '18px',
    borderRadius: '2px',
  },
  chartTooltip: {
    backgroundColor: '#fff',
    padding: '8px',
    border: 'solid rgba(0, 0, 0, 0.25) 1px',
    borderRadius: '4px',
  },
  headlineRow: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: '12px',
    paddingTop: '8px',
  },
  headlineCard: {
    flex: '1 1 150px',
    minWidth: '150px',
    borderRadius: '8px',
    padding: '10px 12px',
    backgroundColor: '#fafafa',
    border: '1px solid rgba(0,0,0,0.08)',
  },
  headlineValue: {
    fontSize: '22px',
    fontWeight: 600,
    lineHeight: 1.1,
  },
  sectionTitle: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: '6px',
    paddingTop: '16px',
    paddingBottom: '4px',
  },
  panelLabel: {
    fontWeight: 600,
    paddingBottom: '4px',
  },
}));

export { useStyles };
