import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import axios from 'axios';
import PropTypes from 'prop-types';
import React, { useState } from 'react';
import { curatorAuthConfig, setCuratorSession } from '../../services/curatorAuth';

/** Must match MIN_PASSWORD_LENGTH in config/curators.js. */
const MIN_LENGTH = 12;

/**
 * Replace the password on the signed-in account.
 *
 * Shown instead of the dashboard when an account is still on a password
 * somebody else chose — which is every account created with --generate, since
 * that password travelled over Slack or email to reach the curator. The
 * server refuses every other endpoint until this succeeds, so this screen is
 * not a courtesy: it is the only thing the session can do.
 *
 * @param {object} props Component props.
 * @param {object} props.curator The signed-in curator.
 * @param {Function} props.onChanged Called with the refreshed profile.
 * @param {Function} props.onSignOut Abandon the change and sign out.
 * @returns {React.ReactElement} The form.
 */
export const ChangePassword = ({ curator, onChanged, onSignOut }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const tooShort = newPassword.length > 0 && newPassword.length < MIN_LENGTH;
  const mismatch = confirmation.length > 0 && confirmation !== newPassword;
  const ready = currentPassword && newPassword.length >= MIN_LENGTH && confirmation === newPassword;

  const submit = async event => {
    event.preventDefault();
    if (!ready || busy) return;

    setBusy(true);
    setError('');
    try {
      const res = await axios.post(
        '/api/admin/auth/change-password',
        { currentPassword, newPassword },
        curatorAuthConfig(),
      );
      // The server issues a fresh token: the old one still says the password
      // must change, and would keep the dashboard locked.
      setCuratorSession(res.data);
      onChanged(res.data.curator);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not change the password.');
      setBusy(false);
    }
  };

  return (
    <Box sx={{ maxWidth: '460px', margin: '0 auto', padding: '48px 16px' }}>
      <Typography variant="h5" component="h1" gutterBottom>
        Set your own password
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ marginBottom: '24px' }}>
        {curator?.name ? `${curator.name}, your` : 'Your'} account was created with a password someone else generated
        and sent to you. Choose your own before using the dashboard.
      </Typography>

      {error ? (
        <Alert severity="error" sx={{ marginBottom: '16px' }}>
          {error}
        </Alert>
      ) : null}

      <form onSubmit={submit}>
        <TextField
          label="Password you were sent"
          type="password"
          fullWidth
          required
          margin="normal"
          autoComplete="current-password"
          value={currentPassword}
          onChange={e => setCurrentPassword(e.target.value)}
        />
        <TextField
          label="New password"
          type="password"
          fullWidth
          required
          margin="normal"
          autoComplete="new-password"
          value={newPassword}
          onChange={e => setNewPassword(e.target.value)}
          error={tooShort}
          helperText={tooShort ? `At least ${MIN_LENGTH} characters.` : `At least ${MIN_LENGTH} characters.`}
        />
        <TextField
          label="Confirm new password"
          type="password"
          fullWidth
          required
          margin="normal"
          autoComplete="new-password"
          value={confirmation}
          onChange={e => setConfirmation(e.target.value)}
          error={mismatch}
          helperText={mismatch ? 'The two do not match.' : ' '}
        />

        <Button
          type="submit"
          variant="contained"
          fullWidth
          disabled={!ready || busy}
          sx={{ marginTop: '12px', minHeight: '46px', color: '#fff !important' }}
        >
          {busy ? <CircularProgress size={22} /> : 'Save and continue'}
        </Button>
      </form>

      <Button onClick={onSignOut} fullWidth sx={{ marginTop: '8px' }} disabled={busy}>
        Sign out instead
      </Button>
    </Box>
  );
};

ChangePassword.propTypes = {
  curator: PropTypes.object,
  onChanged: PropTypes.func.isRequired,
  onSignOut: PropTypes.func.isRequired,
};

export default ChangePassword;
