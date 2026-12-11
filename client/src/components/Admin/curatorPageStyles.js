/**
 * The visual language the curator screens share.
 *
 * Both screens behind the curator sign-in are built from the same pieces: a
 * centred column, a page header with the title on the left and the account
 * actions on the right, a status note, and rounded cards whose own header is a
 * wrapping flex row. These rules are declared once here and spread into each
 * screen's `makeStyles`, so the curation dashboard (/admin) and the record
 * editor (/admin/records) cannot drift apart:
 *
 *   CurationDashboard/CurationDashboardMUI.js  — the dashboard, plus its own
 *                                                stat, delta and pipeline rules
 *   materialUI.js                              — the record editor, plus its
 *                                                own table and dialog rules
 *
 * Screen-specific rules stay in those files; only what both screens use (or
 * would use) belongs here.
 */
const curatorPageRules = theme => {
  const page = {
    maxWidth: '1100px',
    // The app shell is a flex row, so a plain block would be sized by its
    // widest child and push the whole document sideways. These three keep the
    // column inside the window and let the tables scroll within it instead.
    width: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    margin: '0 auto',
    padding: '32px 16px 64px',
  };

  return {
    page,

    // The same column, with more room. The record editor shows the whole CSV,
    // which is far wider than a dashboard card, so it widens the column rather
    // than using a different shell.
    pageWide: {
      ...page,
      maxWidth: '1600px',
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

    // Card padding, which drops on a phone-width window so the content is not
    // left with a sliver of room between two 28px gutters.
    cardBody: {
      padding: '28px !important',
      [theme.breakpoints.down('sm')]: {
        padding: '16px !important',
      },
    },

    cardHeader: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '12px',
      marginBottom: '20px',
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

    actions: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '12px',
      marginTop: '24px',
    },

    // A contained primary button: the theme's primary is light enough that MUI
    // would otherwise pick a dark label for it.
    primaryButton: {
      minHeight: '46px',
      color: '#fff !important',
    },

    secondaryButton: {
      minHeight: '46px',
    },

    // The quiet frame used for anything nested inside a card: the dashboard's
    // pipeline accordion and version boxes, the editor's tables.
    inset: {
      border: '1px solid #e9e9e9',
      borderRadius: '12px',
    },
  };
};

export { curatorPageRules };
