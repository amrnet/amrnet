import { makeStyles } from '@mui/styles';

const useStyles = makeStyles((_theme) => ({
  cardsWrapper: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '16px',
    position: 'relative',

    '@media (max-width: 500px)': {
      rowGap: '8px',
    },
  },
  card: {
    '&.MuiCard-root': {
      borderRadius: '16px',
      overflow: 'visible',
    },
  },
  cardActions: {
    display: 'flex',
    columnGap: '8px',
    justifyContent: 'space-between',
    padding: '16px !important',
  },
  titleWrapper: {
    display: 'flex',
    columnGap: '8px',
  },
  title: {
    display: 'flex',
    flexDirection: 'column',
  },
  actionsWrapper: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  boxWrapper: {
    position: 'relative',
    zIndex: 1,
  },
  loadingBlock: {
    display: 'flex',
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: '0 0 16px 16px',
    backgroundColor: 'white',
    top: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconButton: {
    color: 'pink',
    width: 32,
    height: 32,
    minWidth: 32,
    minHeight: 32,
    padding: 0,
    borderRadius: '50%',
    flexShrink: 0,
    aspectRatio: '1 / 1',
    transition: 'transform 0.2s ease, background-color 0.2s ease',
    '@media (max-width: 500px)': {
      minHeight: 132,
    },

    '&:hover': {
      backgroundColor: 'rgba(0, 0, 0, 0.08)',
      transform: 'scale(1.15)',
    },
  },
}));

export { useStyles };
