/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp } from "firebase/app";
import { 
  getFirestore, 
  doc, 
  getDocFromServer,
  collection,
  onSnapshot,
  Query,
  DocumentReference,
  CollectionReference
} from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Import the Firebase configuration
// Note: For local development in AI Studio, we can try to use the config file
// For Netlify/Production, we MUST use environment variables (VITE_FIREBASE_*)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
};

// If environment variables are missing, we might be in AI Studio local dev
// In that case, we can try to load from the JSON file synchronously if it were possible,
// but since it's not, we'll just advise the user to set the env vars or use the JSON.
// For this specific environment, we'll keep a simple check.

// Initialize Firebase
// We use a fallback to an empty string to avoid crashes during initialization if env vars are missing
const app = initializeApp({
  apiKey: firebaseConfig.apiKey || "",
  authDomain: firebaseConfig.authDomain || "",
  projectId: firebaseConfig.projectId || "",
  appId: firebaseConfig.appId || "",
  storageBucket: firebaseConfig.storageBucket || "",
  messagingSenderId: firebaseConfig.messagingSenderId || "",
});

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || "(default)");
export const auth = getAuth(app);

// Test connection to Firestore
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration. The client is offline.");
    }
  }
}
testConnection();

// Error Handling for Firestore
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Real-time listener wrapper with error handling
 */
export function subscribeToData<T>(
  ref: Query<T> | DocumentReference<T> | CollectionReference<T>,
  onData: (data: T | T[]) => void,
  operationType: OperationType = OperationType.GET
) {
  const path = (ref as any).path || 'unknown';
  return onSnapshot(ref as any, (snapshot: any) => {
    if (snapshot.docs) {
      onData(snapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() })));
    } else {
      onData({ id: snapshot.id, ...snapshot.data() });
    }
  }, (error) => {
    handleFirestoreError(error, operationType, path);
  });
}
