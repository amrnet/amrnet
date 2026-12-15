import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Typography,
} from '@mui/material';
import axios from 'axios';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { curatorAuthConfig, isAuthError } from '../../../services/curatorAuth';
import { useCurator } from '../RequireCurator';
import { useStyles } from './CurationDashboardMUI';

const n = value => (value == null ? '—' : value.toLocaleString('en-GB'));

/** A date the server stored as an ISO string, shown the way a person reads it. */
const when = iso => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

const Stat = ({ label, value, meta, classes }) => (
  <Box className={classes.stat}>
    <Typography className={classes.statLabel}>{label}</Typography>
    <Typography className={classes.statValue}>{value}</Typography>
    {meta ? <Typography className={classes.statMeta}>{meta}</Typography> : null}
  </Box>
);

/**
 * The box where the "+ N new genomes" figure goes.
 *
 * Three states, and which one shows depends on what the upstream check could
 * honestly establish:
 *
 *   no check yet      nothing has been compared
 *   database-wide     a figure, but not one to subtract a collection from
 *   collection        a real difference
 */
const UpdateBox = ({ card, classes }) => {
  if (!card.upstream) {
    return (
      <Box className={classes.deltaUnknown}>
        <Typography variant="subtitle1">Not checked yet</Typography>
        <Typography className={classes.statMeta}>
          Nothing here is out of date — it has simply never been compared. Run the upstream check to populate this.
        </Typography>
      </Box>
    );
  }

  // An Enterobase count covers a whole database, which the catalogue stage
  // later splits into several AMRnet collections. Subtracting one collection's
  // live total from it would produce a confident, wrong number.
  if (card.upstream.scope !== 'collection' || card.upstream.count === null) {
    return (
      <Box className={classes.deltaUnknown}>
        <Typography variant="subtitle1">
          {card.upstream.count === null ? 'No count available' : `${n(card.upstream.count)} upstream`}
        </Typography>
        <Typography className={classes.statMeta}>
          {card.upstream.note || 'This figure covers more than this collection, so no difference is shown.'}
        </Typography>
      </Box>
    );
  }

  const delta = card.upstream.count - card.live.genomes;
  if (delta <= 0) {
    return (
      <Box className={classes.deltaUnknown}>
        <Typography variant="h6">Up to date</Typography>
        <Typography className={classes.statMeta}>No genomes upstream that are not already published.</Typography>
      </Box>
    );
  }

  return (
    <Box className={classes.delta}>
      <Typography className={classes.deltaHeadline}>
        {card.upstream.approximate ? '≈ ' : ''}+ {n(delta)}
      </Typography>
      <Typography variant="body2">new genomes upstream</Typography>
      {card.upstream.approximate && card.upstream.note ? (
        <Typography className={classes.statMeta}>{card.upstream.note}</Typography>
      ) : null}
      {card.pending ? (
        <Box className={classes.deltaSplit}>
          <Box>
            <Typography className={classes.statLabel}>Ready to publish</Typography>
            <Typography variant="h6">{n(card.pending.ready)}</Typography>
          </Box>
          <Box>
            <Typography className={classes.statLabel}>Would be excluded</Typography>
            <Typography variant="h6">{n(card.pending.excluded)}</Typography>
          </Box>
        </Box>
      ) : (
        <Typography className={classes.statMeta} sx={{ marginTop: '8px' }}>
          Not yet harmonised, so how many of these are publishable is unknown.
        </Typography>
      )}
    </Box>
  );
};

/** Release history, with a working Restore button. */
const Versions = ({ card, classes, onRestore, busy }) => {
  if (card.versions.length === 0) {
    return (
      <>
        <Typography className={classes.statLabel} sx={{ marginTop: '24px' }}>
          Published versions
        </Typography>
        <Typography className={classes.statMeta}>
          None recorded. {card.live.unmanaged ? 'This data was published before the engine existed, so there is ' : ''}
          {card.live.unmanaged ? 'nothing to roll back to yet — the first publish through the engine creates v1.' : ''}
        </Typography>
      </>
    );
  }

  return (
    <>
      <Typography className={classes.statLabel} sx={{ marginTop: '24px' }}>
        Published versions
      </Typography>
      <Box className={classes.versionStrip}>
        {card.versions.map(v => (
          <Box key={v.version} className={v.live ? classes.versionBoxLive : classes.versionBox}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Typography variant="subtitle2">v{v.version}</Typography>
              {v.live ? <Chip size="small" color="primary" label="live" /> : null}
            </Box>
            <Typography className={classes.statMeta}>
              {n(v.genomes)} genomes · {when(v.publishedAt)}
            </Typography>
            <Typography className={classes.statMeta}>{v.publishedBy}</Typography>
            {v.restorable ? (
              <Button
                size="small"
                sx={{ marginTop: '4px', paddingLeft: 0 }}
                disabled={busy}
                onClick={() => onRestore(v)}
              >
                Restore
              </Button>
            ) : v.live ? null : (
              <Typography className={classes.statMeta} sx={{ marginTop: '4px', fontStyle: 'italic' }}>
                data pruned
              </Typography>
            )}
          </Box>
        ))}
      </Box>
    </>
  );
};

/**
 * What the engine does to this organism: harmonisation, then classification.
 *
 * Both halves are generated from the engine's own modules, so the page cannot
 * describe rules the pipeline does not actually apply.
 */
const Pipeline = ({ card, classes }) => {
  const p = card.pipeline;
  if (!p) return null;

  return (
    <Accordion className={classes.pipeline} disableGutters elevation={0}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography className={classes.statLabel}>What the engine does to this dataset</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Box className={classes.pipelineGrid}>
          <Box className={classes.pipelineCol}>
            <Typography variant="subtitle2" gutterBottom>
              1 · Harmonised on ingestion
            </Typography>
            <Typography className={classes.statMeta} gutterBottom>
              Reads {p.harmonise.columnsRead.length} columns from{' '}
              {p.source === 'enterobase' ? 'Enterobase' : 'Pathogenwatch'} and adds {p.harmonise.derived.length} of its
              own.
            </Typography>
            <Box component="ul" className={classes.pipelineList}>
              {p.harmonise.derived.map(d => (
                <li key={d.name}>
                  <code>{d.name}</code> — {d.description}
                </li>
              ))}
            </Box>
            <Typography variant="subtitle2" sx={{ marginTop: '12px' }} gutterBottom>
              Excluded when
            </Typography>
            <Box className={classes.ruleChips}>
              {p.harmonise.exclusions.map(rule => (
                <Chip key={rule.id} size="small" variant="outlined" label={rule.label} />
              ))}
            </Box>
            <Typography className={classes.statMeta} sx={{ marginTop: '8px' }}>
              Excluded genomes are kept and flagged, not dropped, so an exclusion can be reviewed and reversed.
            </Typography>
          </Box>

          <Box className={classes.pipelineCol}>
            <Typography variant="subtitle2" gutterBottom>
              2 · Classified after ingestion
            </Typography>
            {p.classify ? (
              <>
                <Typography className={classes.statMeta} gutterBottom>
                  Cut from the <b>{p.classify.database}</b> download, which is harmonised once and then split.
                </Typography>
                <Typography variant="body2" gutterBottom>
                  <b>In this collection:</b> {p.classify.describes}
                </Typography>
                <Typography variant="body2" gutterBottom>
                  <b>Lineage:</b> {p.classify.lineageDescription}
                </Typography>
                {p.classify.siblings.length > 0 ? (
                  <Typography className={classes.statMeta}>
                    Same download also yields {p.classify.siblings.join(' and ')}.
                  </Typography>
                ) : null}
                {p.classify.overlaps.length > 0 ? (
                  <Alert severity="warning" sx={{ marginTop: '10px' }}>
                    {p.classify.overlaps.join(' and ')} overlap: EIEC belongs to both. The collections are not a
                    partition, so their totals do not add up to the download.
                  </Alert>
                ) : null}
              </>
            ) : (
              <Typography className={classes.statMeta}>
                No split. One Pathogenwatch download is already one AMRnet collection.
              </Typography>
            )}
          </Box>
        </Box>
      </AccordionDetails>
    </Accordion>
  );
};

const OrganismCard = ({ card, classes, onRestore, onPublish, busy }) => (
  <Card className={classes.card}>
    <CardContent className={classes.cardBody}>
      <Box className={classes.cardHeader}>
        <Typography variant="h5" component="h2">
          <i>{card.label}</i>
        </Typography>
        <Chip label={card.source} variant="outlined" />
      </Box>

      <Box className={classes.statRow}>
        <Stat
          label="Live now"
          value={n(card.live.genomes)}
          meta={
            card.live.version
              ? `v${card.live.version} · published ${when(card.live.publishedAt)} by ${card.live.publishedBy}`
              : card.live.unmanaged
                ? 'published before the engine existed'
                : 'nothing published yet'
          }
          classes={classes}
        />
        <Stat
          label="Upstream"
          value={card.upstream ? n(card.upstream.count) : '—'}
          meta={card.upstream ? `checked ${when(card.upstream.checkedAt)}` : 'never checked'}
          classes={classes}
        />
        <UpdateBox card={card} classes={classes} />
      </Box>

      <Box className={classes.actions}>
        <Button
          variant="contained"
          className={classes.primaryButton}
          disabled={!card.pending || busy}
          title={
            card.pending
              ? `From run ${card.pending.runId}`
              : 'No candidate release has been synced for this organism yet'
          }
          onClick={() => onPublish(card)}
        >
          {card.pending ? `Publish ${n(card.pending.ready)} genomes` : 'Nothing to publish'}
        </Button>
        <Button variant="outlined" sx={{ minHeight: '46px' }} component={Link} to={`/admin/records?organism=${encodeURIComponent(card.organism)}&name=${encodeURIComponent(card.label)}`}>
          Edit records
        </Button>
      </Box>

      <Versions card={card} classes={classes} onRestore={v => onRestore(card, v)} busy={busy} />

      <Pipeline card={card} classes={classes} />
    </CardContent>
  </Card>
);

export const CurationDashboard = () => {
  const classes = useStyles();
  const { curator, signOut } = useCurator();
  const [cards, setCards] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [publishing, setPublishing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await axios.get('/api/admin/curation/overview', curatorAuthConfig());
      setCards(res.data?.organisms ?? []);
      setError('');
    } catch (err) {
      if (isAuthError(err)) {
        signOut();
        return;
      }
      setCards([]);
      setError(err.response?.data?.error || 'Could not read the curation status.');
    }
  }, [signOut]);

  useEffect(() => {
    load();
  }, [load]);

  const restore = async () => {
    const { card, version } = confirming;
    setBusy(true);
    try {
      const res = await axios.post(
        `/api/admin/curation/${card.organism}/rollback`,
        { version: version.version },
        curatorAuthConfig(),
      );
      setNotice({
        severity: 'success',
        text: `${card.label} is back on v${version.version} (${n(res.data.restored.genomes)} genomes).`,
      });
      setConfirming(null);
      await load();
    } catch (err) {
      if (isAuthError(err)) {
        signOut();
        return;
      }
      setNotice({ severity: 'error', text: err.response?.data?.error || 'The rollback failed.' });
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  };

  // The run id goes back with the request, so the server can refuse to publish
  // something other than what this page was showing when the button was
  // pressed. The sync runs nightly and a tab can be open for a long time.
  const publishUpdate = async () => {
    const card = publishing;
    setBusy(true);
    try {
      const res = await axios.post(
        `/api/admin/curation/${card.organism}/publish`,
        { runId: card.pending.runId },
        curatorAuthConfig(),
      );
      setNotice({
        severity: 'success',
        text: `${card.label} is now on v${res.data.published.version} (${n(res.data.published.genomes)} genomes).`,
      });
      setPublishing(null);
      await load();
    } catch (err) {
      if (isAuthError(err)) {
        signOut();
        return;
      }
      setNotice({ severity: 'error', text: err.response?.data?.error || 'The publish failed.' });
      setPublishing(null);
    } finally {
      setBusy(false);
    }
  };

  if (cards === null) {
    return (
      <Box className={classes.page} sx={{ textAlign: 'center', paddingTop: '80px' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box className={classes.page}>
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

      {error ? (
        <Alert severity="error" sx={{ marginBottom: '24px' }}>
          {error}
        </Alert>
      ) : null}

      {notice ? (
        <Alert severity={notice.severity} sx={{ marginBottom: '24px' }} onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      ) : null}

      <Alert severity="info" className={classes.statusNote}>
        Live genome counts, the version history, Restore and Publish are live. Publish takes the candidate release the
        ingestion pipeline left behind, checks every file against the digest in its manifest, and replaces the live
        collection in one step. Upstream counts come from the scheduled check and appear once it has run with upstream
        credentials configured. A card with nothing to publish has had no candidate synced to this server yet.
      </Alert>

      {cards.length === 0 && !error ? (
        <Alert severity="warning">Your account does not curate any organisms yet.</Alert>
      ) : null}

      {cards.map(card => (
        <OrganismCard
          key={card.organism}
          card={card}
          classes={classes}
          busy={busy}
          onRestore={(c, version) => setConfirming({ card: c, version })}
          onPublish={c => setPublishing(c)}
        />
      ))}

      <Dialog open={Boolean(publishing)} onClose={() => (busy ? null : setPublishing(null))}>
        <DialogTitle>Publish this update?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {publishing
              ? `This replaces what is live on the ${publishing.label} dashboard with ${n(publishing.pending.ready)} genomes from run ${publishing.pending.runId}, harmonised ${when(publishing.pending.createdAt)}. The version it replaces is archived first, so this can be undone.`
              : ''}
          </DialogContentText>
          {publishing?.pending?.exclusions?.length ? (
            <Box sx={{ marginTop: '16px' }}>
              <Typography className={classes.statLabel}>
                Held back ({n(publishing.pending.excluded)} genomes)
              </Typography>
              {publishing.pending.exclusions.map(rule => (
                <Typography key={rule.id} className={classes.statMeta}>
                  {rule.label}: {n(rule.count)}
                </Typography>
              ))}
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPublishing(null)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={publishUpdate} variant="contained" disabled={busy} className={classes.primaryButton}>
            {busy ? 'Publishing…' : 'Publish'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(confirming)} onClose={() => (busy ? null : setConfirming(null))}>
        <DialogTitle>Restore an earlier version?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirming
              ? `This replaces what is live on the ${confirming.card.label} dashboard with v${confirming.version.version} (${n(confirming.version.genomes)} genomes, published ${when(confirming.version.publishedAt)}). The version it replaces is archived first, so this can be undone.`
              : ''}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(null)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={restore} variant="contained" disabled={busy} className={classes.primaryButton}>
            {busy ? 'Restoring…' : 'Restore'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

const cardShape = PropTypes.object;
Stat.propTypes = { label: PropTypes.string, value: PropTypes.node, meta: PropTypes.node, classes: PropTypes.object };
UpdateBox.propTypes = { card: cardShape, classes: PropTypes.object };
Pipeline.propTypes = { card: cardShape, classes: PropTypes.object };
Versions.propTypes = { card: cardShape, classes: PropTypes.object, onRestore: PropTypes.func, busy: PropTypes.bool };
OrganismCard.propTypes = {
  card: cardShape,
  classes: PropTypes.object,
  onRestore: PropTypes.func,
  onPublish: PropTypes.func,
  busy: PropTypes.bool,
};

export default CurationDashboard;
