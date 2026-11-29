'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  testFirestoreConnection,
  ensureUserProfileDoc,
  handleFirestoreError,
  OperationType,
  SavedSystemConfig,
  SavedRunbook,
} from '@/lib/firebase';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  configs: SavedSystemConfig[];
  runbooks: SavedRunbook[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [configs, setConfigs] = useState<SavedSystemConfig[]>([]);
  const [runbooks, setRunbooks] = useState<SavedRunbook[]>([]);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        try {
          await ensureUserProfileDoc(
            nextUser.uid,
            nextUser.displayName || nextUser.email || 'REA Operator'
          );
        } catch (err) {
          console.error('Profile sync error:', err);
        }
      } else {
        setConfigs([]);
        setRunbooks([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      return;
    }

    const configsPath = `users/${user.uid}/configs`;
    const configsQuery = query(
      collection(db, 'users', user.uid, 'configs'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc')
    );

    const unsubConfigs = onSnapshot(
      configsQuery,
      (snap) => {
        const rows: SavedSystemConfig[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SavedSystemConfig, 'id'>),
        }));
        setConfigs(rows);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, configsPath);
        } catch (wrapped) {
          console.error('Configs subscription failed:', wrapped);
        }
      }
    );

    const runbooksPath = `users/${user.uid}/runbooks`;
    const runbooksQuery = query(
      collection(db, 'users', user.uid, 'runbooks'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc')
    );

    const unsubRunbooks = onSnapshot(
      runbooksQuery,
      (snap) => {
        const rows: SavedRunbook[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SavedRunbook, 'id'>),
        }));
        setRunbooks(rows);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, runbooksPath);
        } catch (wrapped) {
          console.error('Runbooks subscription failed:', wrapped);
        }
      }
    );

    return () => {
      unsubConfigs();
      unsubRunbooks();
    };
  }, [authReady, user]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in could not be completed.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to sign out.';
      setAuthError(msg);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        configs: user?.emailVerified ? configs : [],
        runbooks: user?.emailVerified ? runbooks : [],
        signInWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) throw new Error('useFirebase must be used within FirebaseProvider');
  return ctx;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Workspace Recovery</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
            >
              Reset View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
