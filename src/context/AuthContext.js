'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  GoogleAuthProvider,
} from 'firebase/auth';
import { auth as initialAuth, initClientFirebase } from '@/lib/firebaseClient';

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [authInstance, setAuthInstance] = useState(initialAuth);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [runtimeMode, setRuntimeMode] = useState({
    mode: initialAuth ? 'admin_host' : 'unconfigured',
    hubUrl: '',
    orgName: '',
    orgCode: '',
    hasWebConfig: Boolean(initialAuth),
    hasServiceAccount: false,
  });

  const refreshRuntimeConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config/firebase');
      if (!res.ok) return null;
      const cfg = await res.json();
      setRuntimeMode({
        mode: cfg.mode || 'unconfigured',
        hubUrl: cfg.hubUrl || '',
        orgName: cfg.orgName || '',
        orgCode: cfg.orgCode || '',
        hasWebConfig: Boolean(cfg.hasWebConfig),
        hasServiceAccount: Boolean(cfg.hasServiceAccount),
      });

      if (cfg.firebaseConfig?.apiKey && cfg.firebaseConfig?.projectId) {
        const { auth: nextAuth } = initClientFirebase(cfg.firebaseConfig);
        if (nextAuth) {
          setAuthInstance(nextAuth);
        }
      }
      return cfg;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refreshRuntimeConfig().finally(() => {
      // Wait for auth listener below to settle if auth exists
      if (!initialAuth) setLoading(false);
    });
  }, [refreshRuntimeConfig]);

  useEffect(() => {
    if (!authInstance) {
      setLoading(false);
      return undefined;
    }
    const unsubscribe = onAuthStateChanged(authInstance, (user) => {
      setCurrentUser(user);
      setLoading(false);
    });
    return unsubscribe;
  }, [authInstance]);

  const ensureAuthConfigured = () => {
    if (!authInstance) {
      throw new Error('Firebase Web SDK is not configured. Upload your config in /setup or connect to an Organization.');
    }
  };

  const signInWithGoogle = async () => {
    ensureAuthConfigured();
    const provider = new GoogleAuthProvider();
    try {
      const cred = await signInWithPopup(authInstance, provider);
      return cred.user;
    } catch (error) {
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
        return null;
      }
      throw error;
    }
  };

  const signInWithEmail = async (email, password) => {
    ensureAuthConfigured();
    const cred = await signInWithEmailAndPassword(authInstance, email.trim(), password);
    return cred.user;
  };

  const signUpWithEmail = async (email, password, displayName = '') => {
    ensureAuthConfigured();
    const cred = await createUserWithEmailAndPassword(authInstance, email.trim(), password);
    if (displayName && cred.user) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    return cred.user;
  };

  const signOutUser = () => {
    if (!authInstance) return Promise.resolve();
    return signOut(authInstance);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        runtimeMode,
        refreshRuntimeConfig,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        signOutUser,
      }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
}
