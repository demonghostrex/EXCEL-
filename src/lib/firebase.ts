import { deleteApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  FirestoreSettings,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { usernameToAuthEmail } from '../types/school';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  const settings = (
    typeof window !== 'undefined'
      ? {
          experimentalForceLongPolling: true,
          useFetchStreams: false,
        }
      : {}
  ) as FirestoreSettings;

  try {
    return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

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

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function formatAuthErrorMessage(err: unknown, fallback = 'Authentication failed.'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message = err instanceof Error ? err.message : String(err);

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid username or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This username is already taken. Please choose another username or sign in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Username may only use letters, numbers, dots, underscores, or hyphens (3–32 characters).';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many failed attempts. Please wait a moment before trying again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Username/Password sign-in requires the Email/Password sign-in provider to be enabled in Firebase Console (Authentication > Sign-in method > Email/Password).';
  }
  return message || fallback;
}

export async function signInWithUsername(usernameOrEmail: string, password: string) {
  const authEmail = usernameToAuthEmail(usernameOrEmail);
  return signInWithEmailAndPassword(auth, authEmail, password);
}

export async function signUpWithUsername(
  usernameOrEmail: string,
  password: string,
  displayName?: string
) {
  const authEmail = usernameToAuthEmail(usernameOrEmail);
  const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
  if (displayName && displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  return cred;
}

/**
 * Provisions a Username & Password Firebase Auth account for a newly registered teacher
 * on a short-lived secondary Firebase App instance so the Administrator stays signed in.
 */
export async function provisionStaffUsernameAccount(input: {
  username: string;
  password: string;
  fullName: string;
}): Promise<{ status: 'created' | 'already_exists'; authEmail: string }> {
  const authEmail = usernameToAuthEmail(input.username);
  const secondaryAppName = `staff-provisioning-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      authEmail,
      input.password
    );
    if (input.fullName.trim()) {
      await updateProfile(cred.user, { displayName: input.fullName.trim() });
    }
    await signOut(secondaryAuth);
    return { status: 'created', authEmail };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/email-already-in-use') {
      return { status: 'already_exists', authEmail };
    }
    throw new Error(
      formatAuthErrorMessage(err, 'Unable to create login credentials for this staff member.')
    );
  } finally {
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}

export async function signOutUser() {
  return signOut(auth);
}
