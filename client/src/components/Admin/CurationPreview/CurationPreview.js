import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Link,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useCurator } from '../RequireCurator';
import { useStyles } from './CurationPreviewMUI';
import { CHECK_SCHEDULE, LAST_SCHEDULED_CHECK, mockByOrganism, mockOrganisms } from './mockData';

const n = value => value.toLocaleString('en-GB');

const OrganismName = ({ entry }) => (
  <span>
    <i>{entry.italicName}</i>
    {entry.suffix}
  </span>
);

/** One labelled figure in the card's stat row. */
const Stat = ({ label, value, meta, classes }) => (
  <Box className={classes.stat}>
    <Typography className={classes.statLabel}>{label}</Typography>
    <Typography className={classes.statValue}>{value}</Typography>
    {meta ? <Typography className={classes.statMeta}>{meta}</Typography> : null}
  </Box>
);

/**
 * The headline the curator actually came for: how many genomes this update
 * would add, split into what survives harmonisation and what does not.
 */
const DeltaBox = ({ entry, classes }) => {
  const delta = entry.upstream - entry.live;

  if (delta <= 0) {
    return (
      <Box className={classes.deltaUpToDate}>
        <Typography variant="h6">Up to date</Typography>
        <Typography className={classes.statMeta}>
          No genomes upstream that are not already published. Nothing to do.
        </Typography>
      </Box>
    );
  }

  return (
    <Box className={classes.delta}>
      <Typography className={classes.deltaHeadline}>+ {n(delta)}</Typography>
      <Typography variant="body2">new genomes upstream</Typography>
      <Box className={classes.deltaSplit}>
        <Box>
          <Typography className={classes.statLabel}>Ready to publish</Typography>
          <Typography variant="h6">{n(entry.ready)}</Typography>
        </Box>
        <Box>
          <Typography className={classes.statLabel}>Would be excluded</Typography>
          <Typography variant="h6">{n(entry.excluded)}</Typography>
        </Box>
      </Box>
    </Box>
  );
};

/** Release history, so that publishing feels reversible. */
const VersionStrip = ({ entry, classes }) => (
  <>
    <Typography className={classes.statLabel} sx={{ marginTop: '24px' }}>
      Published versions
    </Typography>
    <Box className={classes.versionStrip}>
      {entry.versions.map(v => (
        <Box key={v.version} className={v.live ? classes.versionChipBoxLive : classes.versionChipBox}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Typography variant="subtitle2">v{v.version}</Typography>
            {v.live ? <Chip size="small" color="primary" label="live" /> : null}
          </Box>
          <Typography className={classes.statMeta}>
            {n(v.genomes)} genomes · {v.date}
          </Typography>
          <Typography className={classes.statMeta}>{v.by}</Typography>
          {v.live ? null : (
            <Button size="small" sx={{ marginTop: '4px', paddingLeft: 0 }}>
              Restore
            </Button>
          )}
        </Box>
      ))}
    </Box>
  </>
);

/** The landing view: one card per organism the signed-in curator may update. */
const OrganismCard = ({ entry, onReview, classes }) => {
  const delta = entry.upstream - entry.live;

  return (
    <Card className={classes.card}>
      <CardContent sx={{ padding: '28px !important' }}>
        <Box className={classes.cardHeader}>
          <Typography variant="h5" component="h2">
            <OrganismName entry={entry} />
          </Typography>
          <Chip label={entry.source} variant="outlined" />
        </Box>

        <Box className={classes.statRow}>
          <Stat
            label="Live now"
            value={n(entry.live)}
            meta={`v${entry.version} · published ${entry.publishedAt} by ${entry.publishedBy}`}
            classes={classes}
          />
          <Stat label="Upstream" value={n(entry.upstream)} meta={`checked ${entry.checkedAt}`} classes={classes} />
          <DeltaBox entry={entry} classes={classes} />
        </Box>

        <Box className={classes.actions}>
          <Button
            className={classes.primaryButton}
            variant="contained"
            disabled={delta <= 0}
            onClick={() => onReview(entry.value)}
          >
            Review update
          </Button>
          <Button variant="outlined" sx={{ minHeight: '46px' }}>
            Edit records
          </Button>
          <Button sx={{ minHeight: '46px' }}>Check now</Button>
        </Box>

        <VersionStrip entry={entry} classes={classes} />
      </CardContent>
    </Card>
  );
};

/** The review view: what the update contains, and what it would change. */
const ReviewView = ({ entry, onBack, onPublish, classes }) => {
  const delta = entry.upstream - entry.live;

  return (
    <Card className={classes.card}>
      <CardContent sx={{ padding: '28px !important' }}>
        <Button onClick={onBack} sx={{ paddingLeft: 0, marginBottom: '12px' }}>
          ← All organisms
        </Button>

        <Typography variant="h5" component="h2" gutterBottom>
          Review update · <OrganismName entry={entry} />
        </Typography>
        <Typography className={classes.statMeta} gutterBottom>
          {n(delta)} new genomes from {entry.source}, checked {entry.checkedAt}. Publishing replaces v{entry.version}{' '}
          with v{entry.version + 1}; v{entry.version} stays restorable.
        </Typography>

        <Divider sx={{ margin: '20px 0' }} />

        <Box className={classes.reviewGrid}>
          <Box className={classes.reviewPanel}>
            <Typography variant="subtitle1" gutterBottom>
              Where the new genomes come from
            </Typography>
            <Table size="small">
              <TableBody>
                {entry.topCountries.map(row => (
                  <TableRow key={row.country}>
                    <TableCell>{row.country}</TableCell>
                    <TableCell align="right">{n(row.count)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Typography variant="subtitle1" gutterBottom sx={{ marginTop: '20px' }}>
              Collection year
            </Typography>
            <Table size="small">
              <TableBody>
                {entry.years.map(row => (
                  <TableRow key={row.year}>
                    <TableCell>{row.year}</TableCell>
                    <TableCell align="right">{n(row.count)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <Box className={classes.reviewPanel}>
            <Typography variant="subtitle1" gutterBottom>
              Excluded by harmonisation ({n(entry.excluded)})
            </Typography>
            <Typography className={classes.statMeta} gutterBottom>
              Grouped by rule, so a systematic upstream problem is visible rather than buried row by row.
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Rule</TableCell>
                  <TableCell align="right">Rows</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {entry.exclusions.map(row => (
                  <TableRow key={row.rule}>
                    <TableCell>{row.rule}</TableCell>
                    <TableCell align="right">{n(row.count)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Link href="#" sx={{ fontSize: '0.85rem' }}>
              Download the excluded rows as CSV
            </Link>

            <Typography variant="subtitle1" gutterBottom sx={{ marginTop: '24px' }}>
              What changes on the dashboard
            </Typography>
            <Table size="small">
              <TableBody>
                {entry.impact.map(row => (
                  <TableRow key={row.label}>
                    <TableCell>{row.label}</TableCell>
                    <TableCell align="right">
                      {row.from} → <strong>{row.to}</strong>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        </Box>

        <Box className={classes.actions}>
          <Button className={classes.primaryButton} variant="contained" onClick={onPublish}>
            Publish {n(entry.ready)} genomes
          </Button>
          <Button variant="outlined" sx={{ minHeight: '46px' }} onClick={onBack}>
            Cancel
          </Button>
        </Box>
      </CardContent>
    </Card>
  );
};

export const CurationPreview = () => {
  const classes = useStyles();
  const { curator, signOut } = useCurator();
  const [reviewing, setReviewing] = useState(null);
  const [published, setPublished] = useState(null);

  // Mirrors the server-side remit: an admin sees every organism, a curator
  // sees only the ones they are allowed to update.
  const visible = useMemo(() => {
    const remit = curator?.organisms;
    if (curator?.role === 'admin' || !remit || remit.length === 0) {
      return mockOrganisms;
    }
    return mockOrganisms.filter(entry => remit.includes(entry.value));
  }, [curator]);

  const entry = reviewing ? mockByOrganism[reviewing] : null;

  return (
    <Box className={classes.page}>
      <Alert severity="info" className={classes.mockBanner}>
        Layout mock-up. Every figure on this page is invented and no button does anything — it is here to agree the
        shape of the page before the ingestion engine is built.
      </Alert>

      <Box className={classes.pageHeader}>
        <Box>
          <Typography variant="h4" component="h1">
            AMRnet DB curation
          </Typography>
          <Typography className={classes.statMeta}>
            Signed in as {curator?.name || 'curator'}
            {curator?.scope ? ` · ${curator.scope}` : ''}
          </Typography>
        </Box>
        <Button onClick={signOut}>Sign out</Button>
      </Box>

      <Typography className={classes.scheduleNote} variant="body2">
        {CHECK_SCHEDULE} Last run {LAST_SCHEDULED_CHECK}. Use <strong>Check now</strong> on an organism to count
        upstream again straight away.
      </Typography>

      {published ? (
        <Alert severity="success" sx={{ marginBottom: '24px' }} onClose={() => setPublished(null)}>
          Published {n(mockByOrganism[published].ready)} genomes to <OrganismName entry={mockByOrganism[published]} />{' '}
          as v{mockByOrganism[published].version + 1}. v{mockByOrganism[published].version} remains restorable. (Mock-up
          — nothing was written.)
        </Alert>
      ) : null}

      {entry ? (
        <ReviewView
          entry={entry}
          classes={classes}
          onBack={() => setReviewing(null)}
          onPublish={() => {
            setPublished(entry.value);
            setReviewing(null);
          }}
        />
      ) : (
        visible.map(organism => (
          <OrganismCard key={organism.value} entry={organism} classes={classes} onReview={setReviewing} />
        ))
      )}
    </Box>
  );
};

export default CurationPreview;
