import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { ResolvedPortalIdentity, resolveUserIdentity } from './services/schoolService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPortal } from './components/LoginPortal';
import { AdminSignupPage } from './components/AdminSignupPage';
import { AdminDashboard } from './components/AdminDashboard';
import { TeacherDashboard } from './components/TeacherDashboard';
import { SCHOOL_NAME } from './types/school';

function PortalShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [identity, setIdentity] = useState<ResolvedPortalIdentity | null>(null);
  const [resolvingRole, setResolvingRole] = useState(false);
  const [roleError, setRoleError] = useState<Error | null>(null);
  const [showAdminSignup, setShowAdminSignup] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setIdentity(null);
      setResolvingRole(false);
      return;
    }

    let cancelled = false;
    setResolvingRole(true);
    setRoleError(null);

    resolveUserIdentity(firebaseUser)
      .then((res) => {
        if (!cancelled) {
          setIdentity(res);
          setResolvingRole(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRoleError(err instanceof Error ? err : new Error(String(err)));
          setResolvingRole(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser]);

  if (roleError) {
    throw roleError;
  }

  if (!authReady || (firebaseUser && resolvingRole && !showAdminSignup)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center">
          <p className="font-display text-sm font-semibold text-slate-900">
            {SCHOOL_NAME}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Verifying portal credentials...
          </p>
        </div>
      </div>
    );
  }

  if (showAdminSignup && identity?.kind !== 'admin') {
    return (
      <AdminSignupPage
        onBackToLogin={() => setShowAdminSignup(false)}
        onSignupComplete={(admin) => {
          setShowAdminSignup(false);
          setIdentity({ kind: 'admin', admin });
        }}
      />
    );
  }

  if (!firebaseUser || !identity) {
    return <LoginPortal onOpenAdminSignup={() => setShowAdminSignup(true)} />;
  }

  if (identity.kind === 'admin_signup_needed') {
    return (
      <AdminSignupPage
        pendingAdminUser={{
          uid: identity.uid,
          username: identity.username,
          email: identity.email,
          displayName: identity.displayName,
        }}
        onBackToLogin={() => setShowAdminSignup(false)}
        onSignupComplete={(admin) => setIdentity({ kind: 'admin', admin })}
      />
    );
  }

  if (identity.kind === 'unregistered') {
    return <LoginPortal unregisteredUsername={identity.username} />;
  }

  if (identity.kind === 'inactive_teacher') {
    return (
      <LoginPortal
        inactiveMessage={`Your staff account (${identity.username}) is currently marked as suspended by the Administrator.`}
      />
    );
  }

  if (identity.kind === 'admin') {
    return <AdminDashboard admin={identity.admin} />;
  }

  return <TeacherDashboard profile={identity.profile} staff={identity.staff} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalShell />
    </ErrorBoundary>
  );
}
