import { makeStyles } from '@mui/styles';

const useStyles = makeStyles(() => ({
  koVaccineCoverageGraph: {
    display: 'flex',
    flexDirection: 'column',
    borderTop: '1px solid rgba(0, 0, 0, 0.12)',
    padding: '0px 0px 24px 0px !important',
  },
  sectionTitle: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: '6px',
    paddingTop: '16px',
    paddingBottom: '4px',
  },
  headlineRow: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: '12px',
    paddingTop: '8px',
  },
  headlineCard: {
    flex: '1 1 180px',
    minWidth: '180px',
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
  graph: {
    height: '320px',
    width: '100%',

    '& .recharts-surface': {
      overflow: 'visible',
    },
  },
  tallGraph: {
    height: '280px',
    width: '100%',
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
  tableHeaderRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    borderBottom: '1px solid #ddd',
    paddingBottom: '4px',
    marginBottom: '2px',
  },
  tableRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    padding: '2px 0',
    '&:hover': {
      backgroundColor: 'rgba(0,0,0,0.03)',
    },
  },
  rowLabel: {
    width: '180px',
    minWidth: '180px',
    paddingRight: '8px',
    flexShrink: 0,
  },
  rowCell: {
    flex: '1 1 0',
    minWidth: 0,
    textAlign: 'center',
  },
  noSelection: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    height: '120px',
  },
  chartTooltip: {
    backgroundColor: '#fff',
    padding: '8px',
    border: 'solid rgba(0, 0, 0, 0.25) 1px',
    borderRadius: '4px',
  },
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
  panelLabel: {
    fontWeight: 600,
    paddingBottom: '4px',
  },
}));

export { useStyles };
