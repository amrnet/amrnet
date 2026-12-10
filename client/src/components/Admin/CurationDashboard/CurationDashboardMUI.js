import { makeStyles } from '@mui/styles';
import { curatorPageRules } from '../curatorPageStyles';

// The page shell — column, header, status note, cards, stat type, actions —
// is shared with the record editor and lives in ../curatorPageStyles.js.
// Only what is particular to this screen is declared below.
const useStyles = makeStyles(theme => {
  const shared = curatorPageRules(theme);

  return {
    ...shared,
    statRow: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'stretch',
      gap: '24px',
    },
    stat: {
      minWidth: '190px',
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
      ...shared.inset,
      marginTop: '20px',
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
  };
});

export { useStyles };
