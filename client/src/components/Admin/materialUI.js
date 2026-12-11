import CircularProgress from '@mui/material/CircularProgress';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableSortLabel from '@mui/material/TableSortLabel';
import { makeStyles, withStyles } from '@mui/styles';
import { curatorPageRules } from './curatorPageStyles';

// The tint used for a loaded or selected row, and for a table's header strip:
// the theme's primary at a weight that reads as a highlight, not a state.
const HIGHLIGHT = '#e9f9fc';
const HEADER_BACKGROUND = '#f4f7f8';
const RULE = '#e9e9e9';

// CircularProgress for 'Submit data' and 'Look for changes' dialogs
const CustomCircularProgress = withStyles({
  root: {
    color: 'rgb(31, 187, 211)',
  },
})(CircularProgress);

// The record editor's own rules. The page shell it sits in — column, page
// header, status note, cards, actions, button sizing — is shared with the
// curation dashboard and declared in ./curatorPageStyles.js.
const useStyles = makeStyles(theme => {
  const shared = curatorPageRules(theme);

  return {
    ...shared,

    // Page header: the back link sits above the title, and the account
    // actions wrap underneath it on a narrow window.
    backButton: {
      marginLeft: '-8px',
      marginBottom: '2px',
    },
    headerActions: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '8px',
    },

    // Both tables: a quiet frame inside the card, scrolling on its own rather
    // than stretching the page.
    changesTable: {
      ...shared.inset,
      maxHeight: '400px',
    },
    dataTable: {
      ...shared.inset,
      maxHeight: '600px',
    },

    // Rows
    cellON: {
      backgroundColor: HIGHLIGHT,
    },
    off: {},
    tableRowRoot: {
      '&$tableRowSelected, &$tableRowSelected:hover': {
        backgroundColor: HIGHLIGHT,
      },
    },
    tableRowSelected: {
      backgroundColor: HIGHLIGHT,
    },

    // The actions column is pinned to the right edge, so it needs an opaque
    // background of its own to sit over the cells it scrolls across.
    actionsCell: {
      borderLeft: `1px solid ${RULE}`,
      backgroundColor: theme.palette.background.paper,
    },
    stickyCell: {
      position: 'sticky',
      right: 0,
      borderLeft: `1px solid ${RULE}`,
      backgroundColor: theme.palette.background.paper,
    },
    actionsHeaderCell: {
      backgroundColor: HEADER_BACKGROUND,
      borderLeft: `1px solid ${RULE}`,
    },
    stickyHeaderCell: {
      position: 'sticky',
      right: 0,
      zIndex: 3,
      backgroundColor: HEADER_BACKGROUND,
      borderLeft: `1px solid ${RULE}`,
    },
    checkboxCell: {
      backgroundColor: HEADER_BACKGROUND,
    },

    // Header cell contents: the column name with its filter underneath.
    header: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'stretch',
      gap: '4px',
    },
    headerTitle: {
      display: 'flex',
      flexDirection: 'row',
      justifyContent: 'flex-start',
      whiteSpace: 'nowrap',
    },
    rowHeader: {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    selectFilter: {
      backgroundColor: theme.palette.background.paper,
      textAlign: 'start',
      borderRadius: '8px',
      fontSize: '0.75rem',
      fontWeight: 400,
      '& .MuiSelect-select': {
        padding: '4px 8px',
      },
    },

    // Toolbar above the data table, which doubles as that card's header.
    toolbarMeta: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '8px',
    },
    // Takes the room that is left beside the title and the delete button,
    // rather than claiming the whole row and pushing them onto another line.
    searchInputWrapper: {
      flex: '1 1 220px',
      minWidth: '160px',
      maxWidth: '300px',
    },
    searchInput: {
      backgroundColor: theme.palette.background.paper,
      borderRadius: '8px',
    },

    // Buttons whose width is fixed so the two tables' action columns line up.
    viewButton: {
      minWidth: '72px',
    },

    // Pagination strip under the data table.
    pagination: {
      display: 'flex',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: '8px',
      marginTop: '12px',
    },
    paginationNav: {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
    },
    select: {
      textAlign: 'right',
      textAlignLast: 'right',
      minWidth: 50,
      userSelect: 'none',
      font: 'inherit',
      letterSpacing: 'inherit',
      fontSize: 14,
      backgroundColor: 'transparent',
      '&:focus': {
        backgroundColor: 'transparent',
      },
    },
    choosePage: {
      color: theme.palette.text.secondary,
      whiteSpace: 'nowrap',
    },

    // Row actions in both tables.
    tableActions: {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '4px',
    },
    changesText: {
      display: 'flex',
      flexDirection: 'row',
      flexWrap: 'wrap',
      fontSize: '0.8rem',
    },
    changeKind: {
      fontWeight: 600,
    },

    // Dialogs
    dialog: {
      display: 'flex',
      flexDirection: 'row',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: '16px',
      paddingTop: '8px !important',
    },
    input: {
      marginBottom: 0,
    },
    input2: {
      marginBottom: 0,
    },
    spinner: {
      textAlign: 'center',
      marginTop: '16px',
    },
    tooltipTitle: {
      fontSize: '0.85rem',
      padding: '4px 0',
      lineHeight: 1.4,
    },

    // The full-page overlay shown while the first load checks for changes.
    loaderOverlay: {
      position: 'fixed',
      inset: 0,
      zIndex: theme.zIndex.modal,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      gap: '12px',
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
    },
    loaderMessage: {
      color: '#fff',
      fontWeight: 500,
    },
  };
});

// Header cell for both tables
const StyledHeaderCell = withStyles(theme => ({
  head: {
    backgroundColor: HEADER_BACKGROUND,
    color: theme.palette.text.primary,
    fontWeight: 600,
    borderBottom: `2px solid ${RULE}`,
    whiteSpace: 'nowrap',
  },
  body: {
    fontSize: 14,
  },
}))(TableCell);

// Wrapper for data table
const CustomTableContainer = withStyles(() => ({
  root: {
    maxHeight: '600px',
  },
}))(TableContainer);

// Label for header cells from the data table with order buttons
const CustomTableSortLabel = withStyles(() => ({
  root: {
    color: 'inherit',
    '&:hover': {
      color: 'inherit',
    },
    '&$active': {
      color: 'inherit',
    },
  },
  active: {},
  icon: {
    color: 'inherit !important',
  },
}))(TableSortLabel);

export { CustomCircularProgress, CustomTableContainer, CustomTableSortLabel, StyledHeaderCell, useStyles };
