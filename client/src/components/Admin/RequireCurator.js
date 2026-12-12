import { Box, CircularProgress } from '@mui/material';
import axios from 'axios';
import PropTypes from 'prop-types';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { clearCuratorSession, curatorAuthConfig, getCuratorProfile, getCuratorToken } from '../../services/curatorAuth';
import { ChangePassword } from './ChangePassword';
import { CuratorLogin } from './CuratorLogin';

/**
 * Context exposing the signed-in curator and a way to sign out.
 *
 * The gate owns the session state, so the dashboard inside it can end the
 * session — on an explicit sign-out, or when the server rejects a token
 * mid-session — without reloading the page.
 */
const CuratorContext = createContext({ curator: null, signOut: () => {} });

/**
 * Read the curator session from inside the gate.
 *
 * @returns {{ curator: object|null, signOut: Function }} Current curator and sign-out callback.
 */
export function useCurator() {
  return useContext(CuratorContext);
}

/**
 * Gate its children behind a curator sign-in.
 *
 * This is a convenience for curators, not the security boundary: the server
 * gates every admin endpoint itself, so a visitor who bypasses this screen
 * reaches a dashboard whose requests all fail. Rendering the real page only
 * after a verified session just keeps that from looking like a broken app.
 *
 * @param {object} props Component props.
 * @param {React.ReactNode} props.children The dashboard to show once signed in.
 * @returns {React.ReactElement} Either a spinner, the sign-in screen, or the dashboard.
 */
export const RequireCurator = ({ children }) => {
  // 'checking' until we know whether a stored token is still accepted, so the
  // dashboard never flashes up for an expired session.
  const [status, setStatus] = useState('checking');
  const [curator, setCurator] = useState(getCuratorProfile);

  useEffect(() => {
    let cancelled = false;

    if (!getCuratorToken()) {
      setStatus('signed-out');
      return undefined;
    }

    axios
      .get('/api/admin/auth/me', curatorAuthConfig())
      .then(res => {
        if (cancelled) return;
        const profile = res.data?.curator || getCuratorProfile();
        setCurator(profile);
        setStatus(profile?.mustChangePassword ? 'must-change-password' : 'signed-in');
      })
      .catch(() => {
        if (cancelled) return;
        // Expired, revoked, or the server has no auth configured — in every
        // case there is nothing to resume.
        clearCuratorSession();
        setCurator(null);
        setStatus('signed-out');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(() => {
    const config = curatorAuthConfig();
    clearCuratorSession();
    setCurator(null);
    setStatus('signed-out');
    // Best effort: clears the cookie on same-origin deployments. The token is
    // stateless, so discarding our copy above is what ends the session.
    axios.post('/api/admin/auth/logout', {}, config).catch(() => {});
  }, []);

  const handleSignedIn = useCallback(profile => {
    const next = profile || getCuratorProfile();
    setCurator(next);
    // An account still on a password someone else generated gets the
    // change-password screen, not the dashboard. The server refuses every
    // other endpoint for this session anyway, so showing the dashboard would
    // only produce a page of failed requests.
    setStatus(next?.mustChangePassword ? 'must-change-password' : 'signed-in');
  }, []);

  const handlePasswordChanged = useCallback(profile => {
    setCurator(profile || getCuratorProfile());
    setStatus('signed-in');
  }, []);

  if (status === 'checking') {
    return (
      <Box sx={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (status === 'must-change-password') {
    return <ChangePassword curator={curator} onChanged={handlePasswordChanged} onSignOut={signOut} />;
  }

  if (status !== 'signed-in') {
    return <CuratorLogin onSignedIn={handleSignedIn} />;
  }

  return <CuratorContext.Provider value={{ curator, signOut }}>{children}</CuratorContext.Provider>;
};

RequireCurator.propTypes = {
  children: PropTypes.node.isRequired,
};

export default RequireCurator;
