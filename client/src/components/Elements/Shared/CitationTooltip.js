import { InfoOutlined } from '@mui/icons-material';
import { Box, Link, Tooltip, Typography } from '@mui/material';

/**
 * A help icon that names the source of whatever it sits next to.
 *
 * Anything on the dashboard that comes from an outside source rather than
 * from our own data carries one of these, so a reader never has to guess
 * where a figure or a definition came from.
 *
 * @param reference  a {label, detail, url} object
 * @param extra      optional extra sentence shown above the citation
 */
export const CitationTooltip = ({ reference, extra, size = 'small', sx }) => {
  const ref = reference;
  if (!ref) return null;

  return (
    <Tooltip
      arrow
      placement="top"
      // Keep the tooltip open while the pointer is inside it, so the link is
      // clickable rather than vanishing on the way there.
      enterDelay={200}
      leaveDelay={200}
      componentsProps={{ tooltip: { sx: { maxWidth: 360 } } }}
      title={
        <Box>
          {extra && (
            <Typography variant="caption" component="div" sx={{ marginBottom: '6px' }}>
              {extra}
            </Typography>
          )}
          <Typography variant="caption" component="div" fontWeight={600}>
            {ref.label}
          </Typography>
          {ref.detail && (
            <Typography variant="caption" component="div" sx={{ marginTop: '4px' }}>
              {ref.detail}
            </Typography>
          )}
          {ref.url && (
            <Link
              href={ref.url}
              target="_blank"
              rel="noopener noreferrer"
              variant="caption"
              sx={{ display: 'block', marginTop: '6px', color: '#90caf9' }}
              onClick={event => event.stopPropagation()}
            >
              {ref.url}
            </Link>
          )}
        </Box>
      }
    >
      {/* InfoOutlined, not HelpOutline: the rest of the dashboard marks "there
          is more to read here" with the (i), and a second glyph for the same
          affordance reads as a different kind of control. Colour matches the
          other 38 uses; verticalAlign is kept because these sit inline in
          running text rather than in a controls row. */}
      <InfoOutlined
        fontSize={size}
        sx={{ cursor: 'pointer', color: 'rgba(0,0,0,0.5)', verticalAlign: 'middle', ...sx }}
      />
    </Tooltip>
  );
};
