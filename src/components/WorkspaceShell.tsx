import React, { useState } from 'react';
import {
  Bell,
  Brain,
  CalendarClock,
  CheckSquare,
  Compass,
  GitBranch,
  Link2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Scale,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { MindgroveLogoHero } from './MindgroveLogoHero';
import { useMindgrove } from '../context/MindgroveContext';
import type { AppRoute } from '../types/mindgrove';

interface NavEntry {
  route: AppRoute;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export const WorkspaceShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    workspace,
    route,
    setRoute,
    setQuickCaptureOpen,
    unreadAlertCount,
    runSearch,
    exploreSearching,
    showToast,
    logout,
    toast,
  } = useMindgrove();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [topQuery, setTopQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const pendingDeadlinesCount =
    workspace?.deadlineSuggestions.filter((d) => d.status === 'pending').length || 0;

  const navItems: NavEntry[] = [
    {
      route: 'knowledge-tree',
      label: 'Knowledge Tree',
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      route: 'ai-memory',
      label: 'AI Memory',
      icon: <Brain className="h-4 w-4" />,
      badge: workspace?.memories.length,
    },
    {
      route: 'smart-deadlines',
      label: 'Smart Deadlines',
      icon: <CalendarClock className="h-4 w-4" />,
      badge: pendingDeadlinesCount || undefined,
    },
    {
      route: 'task-manager',
      label: 'Task Manager',
      icon: <CheckSquare className="h-4 w-4" />,
      badge: workspace?.tasks.filter((t) => !t.completed).length || undefined,
    },
    {
      route: 'decisions',
      label: 'Decision Assistant',
      icon: <Scale className="h-4 w-4" />,
    },
    {
      route: 'explore',
      label: 'Knowledge Explore',
      icon: <Compass className="h-4 w-4" />,
    },
    {
      route: 'notifications',
      label: 'Notifications',
      icon: <Bell className="h-4 w-4" />,
      badge: unreadAlertCount || undefined,
    },
    {
      route: 'connections',
      label: 'Google Connections',
      icon: <Link2 className="h-4 w-4" />,
    },
    {
      route: 'settings',
      label: 'Settings & Account',
      icon: <Settings className="h-4 w-4" />,
    },
  ];

  const handleTopSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topQuery.trim() || exploreSearching || searching) return;
    const trimmed = topQuery.trim();
    setSearching(true);
    setRoute('explore');
    try {
      await runSearch(trimmed);
      setTopQuery('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Semantic search failed.', 'danger');
    } finally {
      setSearching(false);
    }
  };

  const navigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    setMobileMenuOpen(false);
  };

  const NavList = ({ compact }: { compact: boolean }) => (
    <nav className="flex-1 space-y-1 px-2.5 py-3" aria-label="Primary navigation">
      {navItems.map((item) => {
        const active = route === item.route;
        return (
          <button
            key={item.route}
            type="button"
            onClick={() => navigate(item.route)}
            title={compact ? item.label : undefined}
            className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              active
                ? 'border border-[#C084FC]/35 bg-gradient-to-r from-[#A855F7]/22 to-[#45DDF5]/10 text-[#F7F2FF] shadow-[0_0_20px_rgba(168,85,247,0.16)]'
                : 'border border-transparent text-[#C4B8D8] hover:bg-white/[0.04] hover:text-[#F7F2FF]'
            }`}
          >
            <div className="flex items-center gap-3 overflow-hidden">
              <span className={active ? 'text-[#45DDF5]' : 'text-[#9185A5] group-hover:text-[#C084FC]'}>
                {item.icon}
              </span>
              {!compact && <span className="truncate">{item.label}</span>}
            </div>
            {!compact && item.badge !== undefined && item.badge > 0 && (
              <span
                className={`ml-2 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                  item.route === 'notifications' && unreadAlertCount > 0
                    ? 'bg-[#FF5C7A]/20 text-[#FF5C7A]'
                    : active
                      ? 'bg-[#45DDF5]/18 text-[#45DDF5]'
                      : 'bg-[#211831] text-[#C4B8D8]'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#090611] text-[#F7F2FF]">
      {/* Desktop Collapsible Left Rail */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#755B91]/25 bg-[#100B1C]/90 transition-all duration-200 lg:flex ${
          railCollapsed ? 'w-[74px]' : 'w-[252px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#755B91]/20 px-4">
          <button
            type="button"
            onClick={() => navigate('knowledge-tree')}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <MindgroveLogoHero size="sm" />
            {!railCollapsed && (
              <div className="min-w-0">
                <div className="truncate font-['Space_Grotesk'] text-base font-bold tracking-tight text-[#F7F2FF]">
                  Mindgrove
                </div>
                <div className="truncate text-[10px] text-[#9185A5]">Second Brain</div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setRailCollapsed((prev) => !prev)}
            className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {railCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <NavList compact={railCollapsed} />

        <div className="border-t border-[#755B91]/20 p-3">
          {!railCollapsed && user && (
            <div className="mb-2.5 rounded-xl border border-[#755B91]/25 bg-[#171126]/80 px-3 py-2">
              <div className="truncate text-xs font-semibold text-[#F7F2FF]">{user.name}</div>
              <div className="truncate text-[11px] text-[#9185A5]">{user.email}</div>
            </div>
          )}
          <button
            type="button"
            onClick={() => logout()}
            title="Sign Out"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#755B91]/30 bg-[#171126]/60 px-3 py-2 text-xs font-medium text-[#C4B8D8] transition hover:border-[#FF5C7A]/40 hover:text-[#FF5C7A]"
          >
            <LogOut className="h-3.5 w-3.5" />
            {!railCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#090611]/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col border-r border-[#755B91]/35 bg-[#100B1C]">
            <div className="flex h-16 items-center justify-between border-b border-[#755B91]/25 px-4">
              <div className="flex items-center gap-2.5">
                <MindgroveLogoHero size="sm" />
                <span className="font-['Space_Grotesk'] text-base font-bold text-[#F7F2FF]">
                  Mindgrove
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-[#9185A5] hover:text-[#F7F2FF]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavList compact={false} />
            <div className="border-t border-[#755B91]/25 p-3">
              <button
                type="button"
                onClick={() => logout()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#755B91]/30 bg-[#171126] px-3 py-2 text-xs font-medium text-[#C4B8D8]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Workspace Header */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#755B91]/25 bg-[#100B1C]/75 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl border border-[#755B91]/35 bg-[#171126] p-2 text-[#C4B8D8] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <form onSubmit={handleTopSearch} className="relative hidden w-72 sm:block md:w-96">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9185A5]" />
              <input
                type="text"
                value={topQuery}
                onChange={(e) => setTopQuery(e.target.value)}
                placeholder={searching ? 'Searching knowledge...' : 'Ask Mindgrove anything...'}
                className="w-full rounded-xl border border-[#755B91]/35 bg-[#171126]/85 py-2 pr-4 pl-10 text-xs text-[#F7F2FF] placeholder-[#9185A5] outline-none transition focus:border-[#45DDF5]"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('notifications')}
              className="relative rounded-xl border border-[#755B91]/35 bg-[#171126]/85 p-2 text-[#C4B8D8] transition hover:border-[#C084FC]/45 hover:text-[#F7F2FF]"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadAlertCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF5C7A] px-1 text-[10px] font-bold text-[#090611]">
                  {unreadAlertCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-3.5 py-2 text-xs font-semibold text-[#F7F2FF] shadow-[0_0_20px_rgba(168,85,247,0.28)] transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              <span>Feed Mindgrove</span>
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="scrollbar-thin relative flex-1 overflow-y-auto">{children}</main>
      </div>

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed right-5 bottom-5 z-50 max-w-sm rounded-2xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-xl ${
            toast.tone === 'danger'
              ? 'border-[#FF5C7A]/45 bg-[#211831]/95 text-[#FF5C7A]'
              : toast.tone === 'success'
                ? 'border-[#55D6A5]/45 bg-[#211831]/95 text-[#55D6A5]'
                : 'border-[#45DDF5]/40 bg-[#211831]/95 text-[#F7F2FF]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
