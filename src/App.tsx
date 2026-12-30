
import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { setAnalyticsConsent, trackPageView } from './lib/analytics.ts';
import type {
  AppRoute,
  ConsentRecord,
  DashboardPayload,
  DisputePrefill,
  NotificationRow,
  RuntimeConfig,
  UserProfileRecord,
  UserRecord,
} from './types/api.ts';
import { ToastProvider, useToast } from './components/ui/Toast.tsx';
import {
  CreditHealthCheckPage,
  LandingPage,
  PublicLayout,
  StaticInfoPage,
} from './components/public/PublicPages.tsx';
import { OnboardingFlow } from './components/auth/OnboardingFlow.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { OverviewPage } from './components/dashboard/OverviewPage.tsx';
import { CreditHealthPage } from './components/credit-health/CreditHealthPage.tsx';
import { ReportsPage } from './components/reports/ReportsPage.tsx';
import { ActionPlanPage } from './components/action-plan/ActionPlanPage.tsx';
import { DisputesPage } from './components/disputes/DisputesPage.tsx';
import { ProgressPage } from './components/progress/ProgressPage.tsx';
import { RemindersPage } from './components/reminders/RemindersPage.tsx';
import { SettingsPage } from './components/settings/SettingsPage.tsx';

const PUBLIC_ROUTES = new Set<AppRoute>([
  '/',
  '/credit-health-check',
  '/about',
  '/privacy',
  '/terms',
]);

const ALL_ROUTES = new Set<AppRoute>([
  '/',
  '/credit-health-check',
  '/about',
  '/privacy',
  '/terms',
  '/dashboard',
  '/credit-health',
  '/reports',
  '/action-plan',
  '/disputes',
  '/progress',
  '/reminders',
  '/settings',
]);

function readInitialRoute(): AppRoute {
  const path = window.location.pathname as AppRoute;
  return ALL_ROUTES.has(path) ? path : '/';
}

/**
 * Return the most recent consent record for a given type.
 * Use the timestamp rather than relying on API array ordering.
 */
function hasGrantedConsent(
  consents: ConsentRecord[],
  consentType: string
): boolean {
  const latest = consents
    .filter((consent) => consent.consentType === consentType)
    .reduce<ConsentRecord | null>((current, candidate) => {
      if (!current) return candidate;

      const currentTime = new Date(current.grantedAt).getTime();
      const candidateTime = new Date(candidate.grantedAt).getTime();

      return candidateTime >= currentTime ? candidate : current;
    }, null);

  return latest?.granted === true;
}

function AppContent() {
  const { notify } = useToast();
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [authReady, setAuthReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [analyticsConsent, setAnalyticsConsentState] = useState(false);

  const [userRecord, setUserRecord] = useState<UserRecord | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfig | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [activatingDemo, setActivatingDemo] = useState(false);
  const [disputePrefill, setDisputePrefill] = useState<DisputePrefill | null>(null);

  const navigate = useCallback((next: AppRoute) => {
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }

    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenDispute = useCallback(
    (prefill: DisputePrefill) => {
      setDisputePrefill(prefill);
      navigate('/disputes');
    },
    [navigate]
  );

  const handleClearDisputePrefill = useCallback(() => {
    setDisputePrefill(null);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(readInitialRoute());
    window.addEventListener('popstate', onPop);

    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) {
        setAnalyticsConsentState(false);
        setAnalyticsConsent(false);
        return;
      }

      const json = await res.json();
      const loadedConsents: ConsentRecord[] = json.consents ?? [];

      setUserRecord(json.user);
      setProfile(json.profile);
      setConsents(loadedConsents);

      const granted = hasGrantedConsent(loadedConsents, 'analytics');

      setAnalyticsConsentState(granted);
      setAnalyticsConsent(granted);

      if (json.config) {
        setRuntimeConfig(json.config);
      }
    } catch (err) {
      setAnalyticsConsentState(false);
      setAnalyticsConsent(false);
      console.error('Failed to load profile:', err);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);

    try {
      const res = await authFetch('/api/dashboard');
      if (!res.ok) return;

      const json: DashboardPayload = await res.json();
      setDashboard(json);
      setNotifications(json.notifications ?? []);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        // Start from a disabled state until the current user's consent is loaded.
        setAnalyticsConsentState(false);
        setAnalyticsConsent(false);

        setSignedIn(true);

        await loadProfile();
        await loadDashboard();

        if (window.location.pathname === '/') {
          // Keep user smoothly landing on dashboard when already logged in from sign-in action.
        }
      } else {
        // Always disable analytics when the user signs out.
        setAnalyticsConsentState(false);
        setAnalyticsConsent(false);

        setSignedIn(false);
        setUserRecord(null);
        setProfile(null);
        setConsents([]);
        setDashboard(null);
        setRuntimeConfig(null);
        setNotifications([]);
      }

      setAuthReady(true);
    });

    return () => unsub();
  }, [loadProfile, loadDashboard]);

  // Track page views only when the current user has granted analytics consent.
  useEffect(() => {
    if (!analyticsConsent) return;

    trackPageView(route);
  }, [route, analyticsConsent]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      notify('Signed in successfully.', 'success');
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';

      if (!msg.includes('popup-closed-by-user')) {
        notify('Unable to sign in right now. Please try again.', 'error');
      }
    }
  };

  const handleSignOut = async () => {
    setAnalyticsConsentState(false);
    setAnalyticsConsent(false);

    await logOut();

    notify('Signed out.', 'info');
    navigate('/');
  };

  const handleActivateDemo = async () => {
    setActivatingDemo(true);

    try {
      const res = await authFetch('/api/demo/activate', { method: 'POST' });

      if (!res.ok) throw new Error('Could not load demo report.');

      notify('Loaded fictional Rahul Sharma demo report.', 'success');

      await loadProfile();
      await loadDashboard();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Demo activation failed.', 'error');
    } finally {
      setActivatingDemo(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await authFetch('/api/notifications/read-all', { method: 'POST' });

      setNotifications((prev) =>
        prev.map((n) => ({
          ...n,
          readAt: n.readAt ?? new Date().toISOString(),
        }))
      );
    } catch {
      // silent
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9F7] flex items-center justify-center">
        <div className="text-center">
          <p className="font-display text-sm font-semibold tracking-tight text-[#153B32]">
            Sure Score Coach
          </p>
          <p className="mt-1 text-xs text-[#707B75]">Loading your workspace...</p>
        </div>
      </div>
    );
  }

  // Public routes
  if (PUBLIC_ROUTES.has(route)) {
    return (
      <PublicLayout
        route={route}
        onNavigate={navigate}
        onSignIn={handleSignIn}
        isAuthenticated={signedIn}
      >
        {route === '/' && (
          <LandingPage
            onNavigate={navigate}
            onSignIn={handleSignIn}
            isAuthenticated={signedIn}
          />
        )}

        {route === '/credit-health-check' && (
          <CreditHealthCheckPage
            onSignIn={handleSignIn}
            onNavigate={navigate}
            isAuthenticated={signedIn}
          />
        )}

        {route === '/about' && <StaticInfoPage type="about" />}
        {route === '/privacy' && <StaticInfoPage type="privacy" />}
        {route === '/terms' && <StaticInfoPage type="terms" />}
      </PublicLayout>
    );
  }

  // Protected routes guard
  if (!signedIn || !userRecord) {
    return (
      <PublicLayout
        route="/"
        onNavigate={navigate}
        onSignIn={handleSignIn}
        isAuthenticated={false}
      >
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#707B75]">
            Protected workspace
          </p>

          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#202925]">
            Sign in to access your workspace
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-[#707B75]">
            Your credit reports, action plan, disputes, and reminders are protected per account.
          </p>

          <button
            type="button"
            onClick={handleSignIn}
            className="btn-primary mt-6 px-6 py-2.5"
          >
            Continue with Google
          </button>
        </div>
      </PublicLayout>
    );
  }

  // Onboarding wizard for newly registered users
  if (profile && !profile.onboardingCompletedAt) {
    return (
      <OnboardingFlow
        initialName={profile.firstName || userRecord.name?.split(' ')[0] || ''}
        onComplete={async (startAction) => {
          await loadProfile();
          await loadDashboard();

          if (startAction === 'upload' || startAction === 'manual') {
            navigate('/reports');
          } else {
            navigate('/dashboard');
          }
        }}
      />
    );
  }

  return (
    <AppShell
      route={route}
      onNavigate={navigate}
      user={userRecord}
      profile={profile}
      notifications={notifications}
      onMarkAllRead={handleMarkAllRead}
      onSignOut={handleSignOut}
    >
      {route === '/dashboard' && (
        <OverviewPage
          data={dashboard}
          loading={loadingDash}
          profile={profile}
          onNavigate={navigate}
          onOpenDispute={handleOpenDispute}
          onActivateDemo={handleActivateDemo}
          activatingDemo={activatingDemo}
        />
      )}

      {route === '/credit-health' && (
        <CreditHealthPage
          data={dashboard}
          loading={loadingDash}
          onNavigate={navigate}
          onRefresh={loadDashboard}
        />
      )}

      {route === '/reports' && (
        <ReportsPage onReportChanged={loadDashboard} config={runtimeConfig} />
      )}

      {route === '/action-plan' && (
        <ActionPlanPage
          recommendations={dashboard?.recommendations ?? []}
          findings={dashboard?.findings ?? []}
          accounts={dashboard?.accounts ?? []}
          isDemo={Boolean(dashboard?.latestReport?.isDemo)}
          onRefresh={loadDashboard}
          onNavigate={navigate}
          onOpenDispute={handleOpenDispute}
        />
      )}

      {route === '/disputes' && (
        <DisputesPage
          disputes={dashboard?.disputes ?? []}
          accounts={dashboard?.accounts ?? []}
          latestReportId={dashboard?.latestReport?.id ?? null}
          onRefresh={loadDashboard}
          prefill={disputePrefill}
          onClearPrefill={handleClearDisputePrefill}
          isDemo={Boolean(dashboard?.latestReport?.isDemo)}
        />
      )}

      {route === '/progress' && <ProgressPage data={dashboard} loading={loadingDash} />}

      {route === '/reminders' && (
        <RemindersPage
          reminders={dashboard?.reminders ?? []}
          onRefresh={loadDashboard}
          config={runtimeConfig}
        />
      )}

      {route === '/settings' && (
        <SettingsPage
          user={userRecord}
          profile={profile}
          consents={consents}
          config={runtimeConfig}
          onRefreshProfile={loadProfile}
          onRefreshDashboard={loadDashboard}
          onAccountDeleted={handleSignOut}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
