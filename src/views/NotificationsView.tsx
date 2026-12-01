import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Info,
  Sparkles,
  X,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';

export const NotificationsView: React.FC = () => {
  const {
    workspace,
    alerts,
    unreadAlertCount,
    markAlertRead,
    dismissAlert,
    markAllAlertsRead,
    updatePreferences,
    setRoute,
    focusMemoryOnTree,
  } = useMindgrove();

  const prefs = workspace?.preferences.notifications;

  const severityStyles = (severity: 'danger' | 'warning' | 'info' | 'success') => {
    switch (severity) {
      case 'danger':
        return {
          border: 'border-[#FF5C7A]/45',
          icon: <AlertTriangle className="h-4 w-4 text-[#FF5C7A]" />,
          badge: 'bg-[#FF5C7A]/15 text-[#FF5C7A]',
        };
      case 'warning':
        return {
          border: 'border-[#FFC66D]/45',
          icon: <AlertTriangle className="h-4 w-4 text-[#FFC66D]" />,
          badge: 'bg-[#FFC66D]/15 text-[#FFC66D]',
        };
      case 'success':
        return {
          border: 'border-[#55D6A5]/35',
          icon: <Sparkles className="h-4 w-4 text-[#55D6A5]" />,
          badge: 'bg-[#55D6A5]/15 text-[#55D6A5]',
        };
      default:
        return {
          border: 'border-[#45DDF5]/35',
          icon: <Info className="h-4 w-4 text-[#45DDF5]" />,
          badge: 'bg-[#45DDF5]/15 text-[#45DDF5]',
        };
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">
            Notifications & Proactive Alerts
          </h1>
          <p className="mt-1 text-sm text-[#C4B8D8]">
            In-app reminders derived directly from your overdue tasks, approaching deadlines,
            pending deadline suggestions, and newly connected knowledge nodes.
          </p>
        </div>

        {unreadAlertCount > 0 && (
          <button
            type="button"
            onClick={() => markAllAlertsRead()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C084FC]/35 bg-[#211831] px-4 py-2 text-xs font-semibold text-[#C084FC] transition hover:border-[#45DDF5]/45 hover:text-[#45DDF5]"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read ({unreadAlertCount})
          </button>
        )}
      </div>

      {prefs && (
        <div className="mg-glass flex flex-wrap items-center gap-4 rounded-2xl px-4 py-3 text-xs text-[#C4B8D8]">
          <span className="font-semibold text-[#F7F2FF]">In-App Alert Channels:</span>
          {(
            [
              { key: 'showOverdueAlerts', label: 'Overdue Tasks' },
              { key: 'showApproachingAlerts', label: 'Approaching Deadlines' },
              { key: 'showSuggestedDeadlines', label: 'Pending Confirmations' },
              { key: 'showMemoryInsights', label: 'Knowledge Links' },
            ] as const
          ).map((item) => (
            <label key={item.key} className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={prefs[item.key]}
                onChange={(e) =>
                  updatePreferences({
                    notifications: {
                      ...prefs,
                      [item.key]: e.target.checked,
                    },
                  })
                }
                className="h-3.5 w-3.5 accent-[#A855F7]"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      )}

      {alerts.length === 0 ? (
        <div className="mg-glass rounded-3xl p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-[#9185A5]" />
          <p className="mt-3 text-sm text-[#C4B8D8]">
            You are all caught up—no active in-app alerts right now.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const st = severityStyles(alert.severity);
            return (
              <div
                key={alert.id}
                className={`mg-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${st.border} ${
                  alert.read ? 'opacity-75' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-xl bg-[#100B1C] p-2">{st.icon}</div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#F7F2FF]">{alert.title}</span>
                      {!alert.read && (
                        <span className="h-2 w-2 rounded-full bg-[#45DDF5]" title="Unread" />
                      )}
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${st.badge}`}>
                        {alert.kind.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#C4B8D8]">{alert.detail}</p>
                    <p className="mt-0.5 text-[11px] text-[#9185A5]">
                      {formatShortDate(alert.timestamp)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      markAlertRead(alert.id);
                      if (alert.targetRoute === 'knowledge-tree' && alert.targetId) {
                        focusMemoryOnTree(alert.targetId);
                      } else {
                        setRoute(alert.targetRoute);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#755B91]/35 bg-[#100B1C] px-3 py-1.5 text-xs font-medium text-[#F7F2FF] hover:border-[#45DDF5]/45"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {!alert.read && (
                    <button
                      type="button"
                      onClick={() => markAlertRead(alert.id)}
                      className="rounded-xl p-1.5 text-[#9185A5] hover:bg-white/5 hover:text-[#55D6A5]"
                      title="Mark read"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => dismissAlert(alert.id)}
                    className="rounded-xl p-1.5 text-[#9185A5] hover:bg-[#FF5C7A]/12 hover:text-[#FF5C7A]"
                    title="Dismiss alert"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
