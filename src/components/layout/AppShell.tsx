import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Activity,
  FileText,
  CheckSquare,
  Scale,
  TrendingUp,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  HelpCircle,
} from 'lucide-react';
import type { AppRoute, NotificationRow, UserProfileRecord, UserRecord } from '../../types/api.ts';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  user: UserRecord;
  profile: UserProfileRecord | null;
  notifications: NotificationRow[];
  onMarkAllRead: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Overview',
    items: [{ route: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'Credit',
    items: [
      { route: '/credit-health', label: 'Credit Health', icon: Activity },
      { route: '/reports', label: 'My Reports', icon: FileText },
      { route: '/action-plan', label: 'Action Plan', icon: CheckSquare },
    ],
  },
  {
    title: 'Management',
    items: [
      { route: '/disputes', label: 'Disputes', icon: Scale },
      { route: '/progress', label: 'Progress', icon: TrendingUp },
      { route: '/reminders', label: 'Reminders', icon: Bell },
    ],
  },
  {
    title: 'Account',
    items: [
      { route: '/settings', label: 'Settings', icon: Settings },
      { route: '/credit-health-check', label: 'Help', icon: HelpCircle },
    ],
  },
];

const MOBILE_TABS: Array<{
  route: AppRoute | 'more';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: '/credit-health', label: 'Health', icon: Activity },
  { route: '/reports', label: 'Reports', icon: FileText },
  { route: '/action-plan', label: 'Plan', icon: CheckSquare },
  { route: 'more', label: 'More', icon: Menu },
];

function getInitials(name: string | null | undefined, email: string): string {
  const base = (name || email.split('@')[0] || 'U').trim();
  const parts = base.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return base.slice(0, 2).toUpperCase();
}

export function AppShell({
  route,
  onNavigate,
  user,
  profile,
  notifications,
  onMarkAllRead,
  onSignOut,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.readAt).length;
  const displayName = profile?.firstName || user.name || user.email.split('@')[0];
  const initials = getInitials(profile?.firstName || user.name, user.email);

  let activeGroup = 'Overview';
  let activeLabel = 'Dashboard';
  for (const group of NAV_GROUPS) {
    const match = group.items.find((i) => i.route === route);
    if (match) {
      activeGroup = group.title;
      activeLabel = match.label;
      break;
    }
  }

  useEffect(() => {
    if (!notifOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [notifOpen]);

  const handleNav = (target: AppRoute) => {
    onNavigate(target);
    setMobileOpen(false);
    setNotifOpen(false);
  };

  const renderSidebarContent = (showCloseButton = false) => (
    <>
      <div className="flex h-14 items-center justify-between border-b border-[#E3E7E4] px-5">
        <button
          type="button"
          onClick={() => handleNav('/dashboard')}
          className="font-display text-[15px] font-semibold tracking-tight text-[#153B32] whitespace-nowrap"
        >
          Sure Score Coach
        </button>
        {showCloseButton && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="rounded-md p-1.5 text-[#707B75] hover:bg-[#F0F3F0] hover:text-[#202925]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#929A95]">
              {group.title}
            </p>
            {group.items.map(({ route: target, label, icon: Icon }) => {
              const active = route === target;
              return (
                <button
                  key={target}
                  type="button"
                  onClick={() => handleNav(target)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F0F3F0] text-[#153B32]'
                      : 'text-[#707B75] hover:bg-[#F8F9F7] hover:text-[#202925]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#153B32]' : 'text-[#929A95]'}`}
                  />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-[#E3E7E4] p-3.5 space-y-2.5">
        <button
          type="button"
          onClick={() => handleNav('/settings')}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-[#F8F9F7] transition-colors"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F0F3F0] font-mono text-[11px] font-semibold text-[#153B32]">
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium text-[#202925]">{displayName}</span>
            <span className="block truncate text-[11px] text-[#707B75]">{user.email}</span>
          </span>
        </button>

        <div className="flex items-center justify-between px-2 pt-1">
          <span className="text-[11px] text-[#929A95]">Sure Financial · India</span>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-[#707B75] hover:bg-[#F0F3F0] hover:text-[#202925] transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </>
  );

  const isMoreRoute =
    route === '/disputes' ||
    route === '/progress' ||
    route === '/reminders' ||
    route === '/settings';

  return (
    <div className="min-h-screen bg-[#F8F9F7] text-[#202925] flex">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen w-[240px] shrink-0 flex-col border-r border-[#E3E7E4] bg-white">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#202925]/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-[264px] max-w-[82vw] flex-col border-r border-[#E3E7E4] bg-white">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Bar (52px mobile, 56px desktop) */}
        <header className="sticky top-0 z-30 flex h-[52px] lg:h-14 items-center justify-between gap-4 border-b border-[#E3E7E4] bg-white/95 backdrop-blur-xs px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => handleNav('/dashboard')}
              className="font-display text-[15px] font-semibold tracking-tight text-[#153B32] whitespace-nowrap shrink-0 lg:hidden"
            >
              Sure Score Coach
            </button>
            <nav
              aria-label="Breadcrumb"
              className="hidden lg:flex items-center gap-2 text-[13px] min-w-0"
            >
              <span className="text-[#707B75] whitespace-nowrap">{activeGroup}</span>
              <span className="text-[#CFD5D1]" aria-hidden="true">/</span>
              <span className="font-medium text-[#202925] truncate">{activeLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" ref={notifRef}>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[#707B75] hover:bg-[#F0F3F0] hover:text-[#202925] transition-colors whitespace-nowrap"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="font-mono text-[11px] font-semibold text-[#153B32] tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#E3E7E4] bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-[#E3E7E4] pb-2.5">
                    <span className="font-display text-sm font-semibold text-[#202925]">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onMarkAllRead();
                          setNotifOpen(false);
                        }}
                        className="text-xs font-medium text-[#153B32] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="mt-1 max-h-72 overflow-y-auto divide-y divide-[#E3E7E4]">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#707B75]">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div key={n.id} className="py-3">
                          <p
                            className={`text-xs font-medium ${
                              n.readAt ? 'text-[#707B75]' : 'text-[#202925]'
                            }`}
                          >
                            {n.title}
                          </p>
                          <p className="mt-1 text-xs leading-snug text-[#707B75]">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleNav('/settings')}
              title="Account settings"
              aria-label="Open account settings"
              className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F0F3F0] font-mono text-[11px] font-semibold text-[#153B32] hover:bg-[#E3E7E4] transition-colors shrink-0"
            >
              {initials}
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 pt-6 pb-24 sm:px-8 sm:pt-8 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (56px; combined sticky height 108px < 15% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-stretch justify-around border-t border-[#E3E7E4] bg-white/95 backdrop-blur-xs lg:hidden"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = tab.route === 'more' ? isMoreRoute || mobileOpen : route === tab.route;
          return (
            <button
              key={tab.label}
              type="button"
              onClick={() => {
                if (tab.route === 'more') {
                  setMobileOpen(true);
                } else {
                  handleNav(tab.route);
                }
              }}
              aria-current={active && tab.route !== 'more' ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                active ? 'text-[#153B32]' : 'text-[#707B75]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#153B32]' : 'text-[#929A95]'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
