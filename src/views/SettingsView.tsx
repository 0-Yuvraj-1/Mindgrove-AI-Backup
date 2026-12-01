import React, { useEffect, useState } from 'react';
import { Cloud, Download, LogOut, Save, Settings } from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';

export const SettingsView: React.FC = () => {
  const {
    user,
    workspace,
    updateAccountName,
    updatePreferences,
    migrateLegacyLocalAccount,
    logout,
    geminiConfigured,
    storageConfigured,
  } = useMindgrove();

  const [name, setName] = useState(user?.name || '');
  const [windowHours, setWindowHours] = useState(
    workspace?.preferences.notifications.approachingWindowHours || 72
  );
  const [savingName, setSavingName] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [legacyEmail, setLegacyEmail] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [migrating, setMigrating] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState<string | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  useEffect(() => {
    if (workspace?.preferences.notifications.approachingWindowHours) {
      setWindowHours(workspace.preferences.notifications.approachingWindowHours);
    }
  }, [workspace?.preferences.notifications.approachingWindowHours]);

  if (!user || !workspace) return null;

  const totalConnections = workspace.nodeConnections.length;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setSavingName(true);
    try {
      await updateAccountName(name.trim());
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveWindow = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await updatePreferences({
        notifications: {
          ...workspace.preferences.notifications,
          approachingWindowHours: windowHours,
        },
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleMigrateLegacy = async (e: React.FormEvent) => {
    e.preventDefault();
    setMigrationError(null);
    setMigrationMessage(null);
    setMigrating(true);
    try {
      const result = await migrateLegacyLocalAccount(legacyEmail, legacyPassword);
      setMigrationMessage(
        result.importedCount > 0
          ? `Successfully migrated ${result.importedCount} record(s) into Cloud Firestore without duplicates.`
          : 'No new items needed migration—all records are already synced.'
      );
      setLegacyPassword('');
    } catch (err) {
      setMigrationError(
        err instanceof Error ? err.message : 'Unable to import legacy local account.'
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mindgrove-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">Settings & Account</h1>
        <p className="mt-1 text-sm text-[#C4B8D8]">
          Manage your profile, alert timing window, Cloud sync, and personal knowledge workspace
          backup.
        </p>
      </div>

      {/* Workspace Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="mg-glass rounded-2xl p-4">
          <div className="text-xs text-[#9185A5]">Memories & Nodes</div>
          <div className="mt-1 text-2xl font-bold text-[#F7F2FF]">
            {workspace.memories.length + workspace.nodes.length}
          </div>
        </div>
        <div className="mg-glass rounded-2xl p-4">
          <div className="text-xs text-[#9185A5]">Root Links</div>
          <div className="mt-1 text-2xl font-bold text-[#45DDF5]">{totalConnections}</div>
        </div>
        <div className="mg-glass rounded-2xl p-4">
          <div className="text-xs text-[#9185A5]">Tasks</div>
          <div className="mt-1 text-2xl font-bold text-[#C084FC]">
            {workspace.tasks.length}
          </div>
        </div>
        <div className="mg-glass rounded-2xl p-4">
          <div className="text-xs text-[#9185A5]">Decisions</div>
          <div className="mt-1 text-2xl font-bold text-[#55D6A5]">
            {workspace.decisions.length}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Account Profile */}
        <form onSubmit={handleSaveName} className="mg-glass space-y-4 rounded-3xl p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#45DDF5]">
            <Settings className="h-4 w-4" />
            Account Profile
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#9185A5]">Account Email</label>
            <input
              type="text"
              disabled
              value={user.email}
              className="w-full rounded-xl border border-[#755B91]/25 bg-[#100B1C]/60 px-3.5 py-2 text-sm text-[#9185A5]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#C4B8D8]">Display Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            />
          </div>
          <div className="space-y-1 text-xs text-[#9185A5]">
            <div>
              Member since {formatShortDate(user.createdAt)} · AI Engine:{' '}
              <span className={geminiConfigured ? 'text-[#55D6A5]' : 'text-[#FFC66D]'}>
                {geminiConfigured ? 'Connected (Server-side Gemini)' : 'Needs GEMINI_API_KEY'}
              </span>
            </div>
            <div>
              Cloud Persistence:{' '}
              <span className="text-[#55D6A5]">
                Firestore Active{storageConfigured ? ' · Storage Bucket Configured' : ''}
              </span>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingName}
            className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:bg-[#A855F7]"
          >
            <Save className="h-3.5 w-3.5" />
            {savingName ? 'Saving...' : 'Save Name'}
          </button>
        </form>

        {/* Alert Preferences & Backup */}
        <div className="space-y-5">
          <form onSubmit={handleSaveWindow} className="mg-glass space-y-4 rounded-3xl p-6">
            <h2 className="text-sm font-bold text-[#F7F2FF]">Deadline Warning Window</h2>
            <p className="text-xs text-[#C4B8D8]">
              Tasks due within this many hours are highlighted in Amber ({'#FFC66D'}) and trigger
              approaching alerts.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={6}
                max={336}
                value={windowHours}
                onChange={(e) => setWindowHours(Number(e.target.value))}
                className="w-28 rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
              />
              <span className="text-xs text-[#9185A5]">hours before due time</span>
            </div>
            <button
              type="submit"
              disabled={savingPrefs}
              className="rounded-xl border border-[#C084FC]/40 bg-[#211831] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:border-[#45DDF5]"
            >
              {savingPrefs ? 'Updating...' : 'Update Threshold'}
            </button>
          </form>

          <div className="mg-glass flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-xl border border-[#45DDF5]/40 bg-[#45DDF5]/10 px-4 py-2 text-xs font-semibold text-[#45DDF5] transition hover:bg-[#45DDF5]/20"
            >
              <Download className="h-4 w-4" />
              Export JSON Backup
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#FF5C7A]/35 bg-[#FF5C7A]/10 px-4 py-2 text-xs font-semibold text-[#FF5C7A] transition hover:bg-[#FF5C7A]/20"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* Legacy Local Migration */}
      <form onSubmit={handleMigrateLegacy} className="mg-glass space-y-4 rounded-3xl p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C084FC]">
            <Cloud className="h-4 w-4" />
            Legacy Local Account Migration
          </div>
          {user.migratedFromLocal && (
            <span className="rounded-full border border-[#55D6A5]/35 bg-[#55D6A5]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#55D6A5]">
              Migrated
            </span>
          )}
        </div>
        <p className="text-xs leading-relaxed text-[#C4B8D8]">
          If you created memories, tasks, or decisions under an earlier local Mindgrove account
          with a different email address, enter those credentials below to copy them safely into
          your Cloud Firestore workspace without creating duplicates or deleting local data.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="email"
            required
            value={legacyEmail}
            onChange={(e) => setLegacyEmail(e.target.value)}
            placeholder="Legacy account email"
            className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-xs text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
          />
          <input
            type="password"
            required
            value={legacyPassword}
            onChange={(e) => setLegacyPassword(e.target.value)}
            placeholder="Legacy account password"
            className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-xs text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
          />
          <button
            type="submit"
            disabled={migrating}
            className="rounded-xl border border-[#C084FC]/45 bg-[#211831] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:border-[#45DDF5] disabled:opacity-60"
          >
            {migrating ? 'Migrating...' : 'Import Local Workspace'}
          </button>
        </div>

        {migrationMessage && (
          <div className="rounded-xl border border-[#55D6A5]/35 bg-[#55D6A5]/10 px-3.5 py-2 text-xs text-[#55D6A5]">
            {migrationMessage}
          </div>
        )}
        {migrationError && (
          <div className="rounded-xl border border-[#FF5C7A]/35 bg-[#FF5C7A]/10 px-3.5 py-2 text-xs text-[#FF5C7A]">
            {migrationError}
          </div>
        )}
      </form>
    </div>
  );
};
