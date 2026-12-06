import { Alert, Box, Button, CircularProgress, Paper, TextField, Typography } from '@mui/material';
import axios from 'axios';
import PropTypes from 'prop-types';
import React, { useEffect, useState } from 'react';
import { API_ENDPOINT } from '../../constants';
import { setCuratorSession } from '../../services/curatorAuth';

/**
 * Sign-in screen for the curator admin dashboard.
 *
 * There is deliberately no "create an account" link: curator accounts can
 * rewrite the database, so they are created on the server with
 * scripts/seed-curator.js and handed out, not self-registered.
 *
 * @param {object} props Component props.
 * @param {Function} props.onSignedIn Called with the curator profile once sign-in succeeds.
 * @returns {React.ReactElement} The sign-in form.
 */
export const CuratorLogin = ({ onSignedIn }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [configured, setConfigured] = useState(true);

  // Ask the server whether curator auth is set up at all. Without this, a
  // server missing AMRNET_JWT_SECRET would reject every correct password and
  // look like it had lost the accounts.
  useEffect(() => {
    let cancelled = false;

    axios
      .get(`${API_ENDPOINT}admin/auth/status`)
      .then(res => {
        if (!cancelled) {
          setConfigured(res.data?.configured !== false);
        }
      })
      .catch(() => {
        // If even the status check fails, let the sign-in attempt produce the
        // real error rather than guessing at the cause here.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Submit the credentials and store the session on success.
   *
   * @param {React.FormEvent} event Form submit event.
   * @returns {Promise<void>} Resolves when the attempt finishes.
   */
  const handleSubmit = async event => {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const res = await axios.post(`${API_ENDPOINT}admin/auth/login`, {
        username: username.trim(),
        password,
      });

      setCuratorSession(res.data);
      setPassword('');
      onSignedIn(res.data.curator);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        setError('Too many sign-in attempts. Please wait a few minutes and try again.');
      } else if (status === 503) {
        setConfigured(false);
        setError('');
      } else {
        setError(err?.response?.data?.error || 'Sign-in failed. Please try again.');
      }
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '70vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 2,
      }}
    >
      <Paper elevation={3} sx={{ padding: 4, maxWidth: 420, width: '100%' }}>
        <Typography variant="h5" component="h1" gutterBottom>
          Curator sign-in
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ marginBottom: 3 }}>
          The AMRnet admin dashboard is for database curators. Sign in to view and update the databases.
        </Typography>

        {!configured && (
          <Alert severity="warning" sx={{ marginBottom: 2 }}>
            Curator sign-in is not configured on this server yet, so nobody can sign in. An administrator needs to set{' '}
            <code>AMRNET_JWT_SECRET</code> and create an account with <code>scripts/seed-curator.js</code>.
          </Alert>
        )}

        {error && (
          <Alert severity="error" sx={{ marginBottom: 2 }}>
            {error}
          </Alert>
        )}

        <form onSubmit={handleSubmit}>
          <TextField
            label="Username"
            value={username}
            onChange={event => setUsername(event.target.value)}
            fullWidth
            required
            autoFocus
            autoComplete="username"
            disabled={submitting || !configured}
            sx={{ marginBottom: 2 }}
          />
          <TextField
            label="Password"
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            fullWidth
            required
            autoComplete="current-password"
            disabled={submitting || !configured}
            sx={{ marginBottom: 3 }}
          />
          <Button
            type="submit"
            variant="contained"
            fullWidth
            disabled={submitting || !configured || !username.trim() || !password}
          >
            {submitting ? <CircularProgress size={24} color="inherit" /> : 'Sign in'}
          </Button>
        </form>

        <Typography variant="caption" color="text.secondary" component="p" sx={{ marginTop: 3 }}>
          Curator accounts are created by the AMRnet team. There is no self-registration — contact the team if you need
          access.
        </Typography>
      </Paper>
    </Box>
  );
};

CuratorLogin.propTypes = {
  onSignedIn: PropTypes.func.isRequired,
};

export default CuratorLogin;
