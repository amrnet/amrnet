import { makeStyles } from '@mui/styles';

const useStyles = makeStyles(theme => ({
  page: {
    maxWidth: '1100px',
    margin: '0 auto',
    padding: '32px 16px 64px',
  },
  pageHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: '16px',
    marginBottom: '20px',
  },
  statusNote: {
    marginBottom: '28px',
  },
  card: {
    '&.MuiCard-root': {
      borderRadius: '16px',
    },
    marginBottom: '24px',
  },
  cardHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    marginBottom: '20px',
  },
  statRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: '24px',
  },
  stat: {
    minWidth: '190px',
  },
  statLabel: {
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    fontSize: '0.7rem',
    color: theme.palette.text.secondary,
  },
  statValue: {
    fontSize: '1.6rem',
    lineHeight: 1.2,
    fontWeight: 600,
  },
  statMeta: {
    color: theme.palette.text.secondary,
    fontSize: '0.8rem',
  },
  delta: {
    flex: '1 1 260px',
    borderRadius: '12px',
    border: `2px solid ${theme.palette.primary.main}`,
    padding: '16px 20px',
  },
  // The same box when there is no figure to show: a quieter border, so an
  // unchecked organism does not read as an alert.
  deltaUnknown: {
    flex: '1 1 260px',
    borderRadius: '12px',
    border: '2px solid #e0e0e0',
    padding: '16px 20px',
  },
  deltaHeadline: {
    fontSize: '1.9rem',
    fontWeight: 700,
    lineHeight: 1.1,
    color: theme.palette.primary.main,
  },
  deltaSplit: {
    display: 'flex',
    gap: '20px',
    marginTop: '8px',
    flexWrap: 'wrap',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
    marginTop: '24px',
  },
  primaryButton: {
    minHeight: '46px',
    color: '#fff !important',
  },
  versionStrip: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
    marginTop: '12px',
  },
  versionBox: {
    border: '1px solid #e0e0e0',
    borderRadius: '10px',
    padding: '10px 14px',
    minWidth: '180px',
  },
  pipeline: {
    marginTop: '20px',
    border: '1px solid #e9e9e9',
    borderRadius: '12px',
    '&:before': { display: 'none' },
  },
  pipelineGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '28px',
  },
  pipelineCol: {
    flex: '1 1 320px',
    minWidth: 0,
  },
  pipelineList: {
    margin: 0,
    paddingLeft: '18px',
    fontSize: '0.8rem',
    color: theme.palette.text.secondary,
    '& li': { marginBottom: '2px' },
    '& code': {
      fontSize: '0.75rem',
      background: '#f3f3f3',
      padding: '1px 4px',
      borderRadius: '4px',
    },
  },
  ruleChips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
  },
  versionBoxLive: {
    border: `1px solid ${theme.palette.primary.main}`,
    background: 'rgba(31, 187, 211, 0.08)',
    borderRadius: '10px',
    padding: '10px 14px',
    minWidth: '180px',
  },
}));

export { useStyles };
