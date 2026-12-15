import { Edit } from '@mui/icons-material';
import { Button, IconButton, Tooltip, useMediaQuery } from '@mui/material';
import { forwardRef } from 'react';

// Opens a card's plotting options. Wide screens get a small labelled pill in
// the dashboard's button style; narrow screens keep the compact edit icon.
// className styles only the icon: cards size it for a 32px square, which
// would squash the labelled button.
export const PlottingOptionsButton = forwardRef(function PlottingOptionsButton(
  { active, onClick, className },
  ref,
) {
  const isLargeScreen = useMediaQuery('(min-width:1000px)');

  const handleClick = e => {
    e.stopPropagation();
    onClick(e);
  };

  if (isLargeScreen) {
    return (
      <Button
        ref={ref}
        variant="contained"
        size="small"
        disableElevation
        startIcon={<Edit sx={{ fontSize: '14px !important' }} />}
        onClick={handleClick}
        sx={{
          height: 26,
          minWidth: 0,
          px: 1.25,
          ml: 1,
          flexShrink: 0,
          alignSelf: 'center',
          borderRadius: '100px',
          textTransform: 'none',
          fontSize: '12px',
          fontWeight: 500,
          lineHeight: 1,
          whiteSpace: 'nowrap',
          color: '#fff',
          backgroundColor: 'primary.main',
          '&:hover': { backgroundColor: 'primary.dark' },
          '& .MuiButton-startIcon': { mr: 0.5, ml: 0 },
          ...(active && { boxShadow: theme => `0 0 0 2px ${theme.palette.primary.light}` }),
        }}
      >
        Plotting options
      </Button>
    );
  }

  return (
    <Tooltip title="Edit plotting options" placement="top">
      <IconButton
        ref={ref}
        className={className}
        size="small"
        color={active ? 'primary' : 'default'}
        onClick={handleClick}
        sx={{ borderRadius: '50%' }}
      >
        <Edit fontSize="small" />
      </IconButton>
    </Tooltip>
  );
});
