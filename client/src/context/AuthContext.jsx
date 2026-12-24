import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { authApi } from '../services/authService';
import {
  getAccessToken,
  refreshAudienceSession,
  setAccessToken,
  setSessionExpiredHandler,
} from '../services/apiClient.js';

const AuthContext = createContext(null);

const emptyAudience = () => ({
  user: null,
  vendor: null,
  initialized: false,
  loading: false,
  error: '',
});

export function AuthProvider({ children }) {
  const [sessions, setSessions] = useState({
    customer: emptyAudience(),
    vendor: emptyAudience(),
    admin: emptyAudience(),
  });

  const updateAudience = useCallback((audience, patch) => {
    setSessions((prev) => ({
      ...prev,
      [audience]: { ...prev[audience], ...patch },
    }));
  }, []);

  useEffect(() => {
    for (const aud of ['customer', 'vendor', 'admin']) {
      setSessionExpiredHandler(aud, () => {
        setSessions((prev) => {
          if (prev[aud].user) {
            toast.error('Your session expired. Please sign in again.');
          }
          return {
            ...prev,
            [aud]: { user: null, vendor: null, initialized: true, loading: false },
          };
        });
      });
    }
  }, []);

  const ensureSession = useCallback(
    async (audience, force = false) => {
      let shouldSkip = false;
      setSessions((prev) => {
        if (!force && (prev[audience].initialized || prev[audience].loading)) {
          shouldSkip = true;
          return prev;
        }
        return { ...prev, [audience]: { ...prev[audience], loading: true, error: '' } };
      });
      if (shouldSkip) return null;

      try {
        let data;
        if (getAccessToken(audience)) {
          data = await authApi.me(audience);
        } else {
          data = await refreshAudienceSession(audience);
          if (audience === 'vendor' && data?.accessToken) {
            const meData = await authApi.me('vendor');
            data = { ...data, vendor: meData.vendor, user: meData.user };
          }
        }
        updateAudience(audience, {
          user: data?.user || null,
          vendor: data?.vendor || null,
          initialized: true,
          loading: false,
          error: '',
        });
        return data;
      } catch (error) {
        const expired = error.response?.status === 401;
        if (expired) setAccessToken(audience, null);
        updateAudience(audience, {
          ...(expired ? { user: null, vendor: null } : {}),
          initialized: true,
          loading: false,
          error: expired ? '' : 'We could not verify your session. Check your connection and try again.',
        });
        return null;
      }
    },
    [updateAudience]
  );

  const refreshMe = useCallback(
    async (audience) => {
      try {
        const data = await authApi.me(audience);
        updateAudience(audience, {
          user: data?.user || null,
          vendor: data?.vendor || null,
          initialized: true,
          error: '',
        });
        return data;
      } catch {
        return null;
      }
    },
    [updateAudience]
  );

  const login = useCallback(
    async (audience, credentials) => {
      const data = await authApi.login(audience, credentials);
      setAccessToken(audience, data.accessToken);
      updateAudience(audience, {
        user: data.user,
        vendor: data.vendor || null,
        initialized: true,
        loading: false,
        error: '',
      });
      return data;
    },
    [updateAudience]
  );

  const logout = useCallback(
    async (audience) => {
      try {
        await authApi.logout(audience);
      } catch {
        // clear locally regardless
      }
      setAccessToken(audience, null);
      updateAudience(audience, {
        user: null,
        vendor: null,
        initialized: true,
        loading: false,
        error: '',
      });
    },
    [updateAudience]
  );

  const logoutAll = useCallback(
    async (audience) => {
      try {
        await authApi.logoutAll(audience);
      } catch {
        // ignore
      }
      setAccessToken(audience, null);
      updateAudience(audience, {
        user: null,
        vendor: null,
        initialized: true,
        loading: false,
        error: '',
      });
    },
    [updateAudience]
  );

  const value = {
    sessions,
    ensureSession,
    refreshMe,
    login,
    logout,
    logoutAll,
    setUser: (audience, user) => updateAudience(audience, { user }),
    setVendor: (audience, vendor) => updateAudience(audience, { vendor }),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(audience) {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  if (!audience) return ctx;
  const s = ctx.sessions[audience];
  return {
    user: s.user,
    vendor: s.vendor,
    initialized: s.initialized,
    loading: s.loading,
    error: s.error,
    isAuthenticated: Boolean(s.user),
    ensureSession: (force) => ctx.ensureSession(audience, force),
    refreshMe: () => ctx.refreshMe(audience),
    login: (creds) => ctx.login(audience, creds),
    logout: () => ctx.logout(audience),
    logoutAll: () => ctx.logoutAll(audience),
    setUser: (u) => ctx.setUser(audience, u),
    setVendor: (v) => ctx.setVendor(audience, v),
  };
}
