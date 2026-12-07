import { InfoOutlined } from '@mui/icons-material';
import { Box, Link, Tooltip, Typography } from '@mui/material';
import { REFERENCES } from '../../../util/vaccineCoverage';

/**
 * A help icon that names the source of whatever it sits next to.
 *
 * Every number in the Vaccine Coverage panel that comes from the literature
 * rather than from our own data carries one of these, so a reader never has to
 * guess where a serotype list or a coverage definition came from.
 *
 * @param reference  key into REFERENCES, or a {label, detail, url} object
 * @param extra      optional extra sentence shown above the citation
 */
export const CitationTooltip = ({ reference, extra, size = 'small', sx }) => {
  const ref = typeof reference === 'string' ? REFERENCES[reference] : reference;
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
