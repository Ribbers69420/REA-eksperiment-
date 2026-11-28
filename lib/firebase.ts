'use client';

import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type SavedConfigKind = 'win11_offline' | 'installer' | 'setup' | 'engine';
export type SavedConfigTargetOs =
  | 'windows_11_x64'
  | 'macos_arm64'
  | 'macos_x64'
  | 'linux_x86_64'
  | 'linux_arm64'
  | 'cross_platform';

export interface SavedSystemConfig {
  id: string;
  ownerId: string;
  title: string;
  kind: SavedConfigKind;
  targetOs: SavedConfigTargetOs;
  summary: string;
  clients: string[];
  envLines: string[];
  scriptContent: string;
  status: 'draft' | 'verified' | 'archived';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavedRunbook {
  id: string;
  ownerId: string;
  title: string;
  category: 'doctor' | 'grounding';
  querySummary: string;
  analysisMarkdown: string;
  sourceUrls: string[];
  status: 'open' | 'resolved';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export async function ensureUserProfileDoc(
  uid: string,
  displayName: string,
  preferredOs: 'windows_11_x64' | 'macos_arm64' | 'macos_x64' | 'linux_x86_64' | 'linux_arm64' = 'windows_11_x64'
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeName = (displayName.trim() || 'REA Operator').slice(0, 120);
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: safeName,
        preferredOs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        preferredOs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSystemConfigToFirestore(
  uid: string,
  input: {
    title: string;
    kind: SavedConfigKind;
    targetOs: SavedConfigTargetOs;
    summary: string;
    clients: string[];
    envLines: string[];
    scriptContent: string;
  }
): Promise<string> {
  const path = `users/${uid}/configs`;
  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'configs'), {
      ownerId: uid,
      title: (input.title.trim() || 'Untitled Configuration').slice(0, 140),
      kind: input.kind,
      targetOs: input.targetOs,
      summary: (input.summary.trim() || 'Saved REA configuration').slice(0, 500),
      clients: input.clients.slice(0, 42).map((c) => String(c).slice(0, 64)),
      envLines: input.envLines.slice(0, 30).map((e) => String(e).slice(0, 240)),
      scriptContent: (input.scriptContent.trim() || '# Empty').slice(0, 24000),
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSystemConfigStatus(
  uid: string,
  configId: string,
  status: 'verified' | 'archived'
): Promise<void> {
  const path = `users/${uid}/configs/${configId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'configs', configId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSystemConfig(uid: string, configId: string): Promise<void> {
  const path = `users/${uid}/configs/${configId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'configs', configId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveRunbookToFirestore(
  uid: string,
  input: {
    title: string;
    category: 'doctor' | 'grounding';
    querySummary: string;
    analysisMarkdown: string;
    sourceUrls: string[];
  }
): Promise<string> {
  const path = `users/${uid}/runbooks`;
  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'runbooks'), {
      ownerId: uid,
      title: (input.title.trim() || 'Untitled Runbook').slice(0, 160),
      category: input.category,
      querySummary: (input.querySummary.trim() || 'Diagnostic query').slice(0, 1000),
      analysisMarkdown: (input.analysisMarkdown.trim() || 'No details').slice(0, 32000),
      sourceUrls: input.sourceUrls.slice(0, 20).map((u) => String(u).slice(0, 500)),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveRunbook(uid: string, runbookId: string): Promise<void> {
  const path = `users/${uid}/runbooks/${runbookId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'runbooks', runbookId), {
      status: 'resolved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRunbook(uid: string, runbookId: string): Promise<void> {
  const path = `users/${uid}/runbooks/${runbookId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'runbooks', runbookId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
