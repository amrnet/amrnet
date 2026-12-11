import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import axios from 'axios';
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { setCuratorSession } from '../../services/curatorAuth';

/** Must match MIN_PASSWORD_LENGTH in config/curators.js. */
const MIN_LENGTH = 12;

/**
 * Accept an invitation and choose a first password.
 *
 * This is where the link in an invitation email lands. It differs from
 * ChangePassword in what it does not ask for: there is no current password,
 * because the account was created without a usable one. That is the point of
 * inviting rather than generating — no password AMRnet chose is ever written in
 * an email or left in an inbox, and the first one the account has is one only
 * the curator has seen.
 *
 * The link is checked before the form is shown, so an expired or used link says
 * so instead of taking a password and then refusing it.
 *
 * @returns {React.ReactElement} The invitation screen.
 */
export const SetPassword = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';

  const [checking, setChecking] = useState(true);
  const [invitation, setInvitation] = useState(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    /*
     * A new token means a new check, so clear what the last one left. Without
     * this, a curator who opens a dead link and then a working one keeps the
     * dead link's error above the form; the other way round is worse, because
     * the previous invitation stays on screen and offers to set a password
     * that the token in the URL can no longer set.
     */
    setError('');
    setInvitation(null);
    setChecking(true);

    if (!token) {
      setError('This link is missing its token. Use the link from your invitation email.');
      setChecking(false);
      return;
    }
    let abandoned = false;
    axios
      .get(`/api/admin/auth/invitation/${encodeURIComponent(token)}`)
      .then(res => {
        if (!abandoned) setInvitation(res.data);
      })
      .catch(err => {
        if (!abandoned) setError(err.response?.data?.error || 'Could not check this link.');
      })
      .finally(() => {
        if (!abandoned) setChecking(false);
      });
    return () => {
      abandoned = true;
    };
  }, [token]);

  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirmation.length > 0 && confirmation !== password;
  const ready = password.length >= MIN_LENGTH && confirmation === password;

  const submit = async event => {
    event.preventDefault();
    if (!ready || busy) return;

    setBusy(true);
    setError('');
    try {
      const res = await axios.post('/api/admin/auth/set-password', { token, password });
      // The response carries a session, so accepting the invitation signs them
      // in rather than sending them to a login form they have no password for
      // yet — they have one now, but typing it again proves nothing.
      setCuratorSession(res.data);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Could not set the password.');
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <Box sx={{ maxWidth: '460px', margin: '0 auto', padding: '48px 16px', textAlign: 'center' }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: '460px', margin: '0 auto', padding: '48px 16px' }}>
      <Typography variant="h5" component="h1" gutterBottom>
        Choose your password
      </Typography>

      {invitation ? (
        <Typography variant="body2" color="text.secondary" sx={{ marginBottom: '24px' }}>
          Welcome, {invitation.name}. Your AMRnet curation account is <strong>{invitation.username}</strong>, covering{' '}
          {invitation.scope}. Choose a password of at least {invitation.minPasswordLength || MIN_LENGTH} characters —
          nobody else has ever seen it, and nobody else will.
        </Typography>
      ) : null}

      {error ? (
        <Alert severity="error" sx={{ marginBottom: '16px' }}>
          {error}
        </Alert>
      ) : null}

      {invitation ? (
        <form onSubmit={submit}>
          <TextField
            label="Password"
            type="password"
            fullWidth
            required
            margin="normal"
            autoComplete="new-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            error={tooShort}
            helperText={tooShort ? `At least ${MIN_LENGTH} characters.` : ' '}
          />
          <TextField
            label="Confirm password"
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
            {busy ? <CircularProgress size={22} /> : 'Save and sign in'}
          </Button>
        </form>
      ) : (
        <Button onClick={() => navigate('/admin')} fullWidth variant="outlined">
          Go to sign in
        </Button>
      )}
    </Box>
  );
};

export default SetPassword;
