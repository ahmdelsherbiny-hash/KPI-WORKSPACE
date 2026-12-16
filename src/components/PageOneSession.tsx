import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Cloud,
  CloudOff,
  Copy,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { MasterCatalog, SessionRecord } from '../types';
import { getEffectiveStatus } from '../utils/exportExcel';

interface PageOneSessionProps {
  apiUrl: string;
  mode: 'live' | 'demo';
  connectionError?: string;
  catalog: MasterCatalog;
  sessions: SessionRecord[];
  isLoading: boolean;
  userName: string;
  onCreateSession: (sessionName: string) => void;
  onLoadSession: (session: SessionRecord) => void;
  onDuplicateSession: (session: SessionRecord) => void;
  onConnectApiUrl: (newUrl: string) => void;
  onRefreshSessions: () => void;
}

export const PageOneSession: React.FC<PageOneSessionProps> = ({
  apiUrl,
  mode,
  connectionError,
  catalog,
  sessions,
  isLoading,
  userName,
  onCreateSession,
  onLoadSession,
  onDuplicateSession,
  onConnectApiUrl,
  onRefreshSessions,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSheetModal, setShowSheetModal] = useState(false);
  const [draftApiUrl, setDraftApiUrl] = useState(apiUrl);
  const [copiedLink, setCopiedLink] = useState(false);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.sessionName.toLowerCase().includes(q) ||
        s.createdBy.toLowerCase().includes(q) ||
        s.lastModifiedBy.toLowerCase().includes(q)
    );
  }, [sessions, searchQuery]);

  const countSelected = (session: SessionRecord) => {
    const statuses = session.state?.statuses || {};
    let cur = 0;
    let sug = 0;
    for (const k of catalog.currentKpis) {
      if (getEffectiveStatus(k.id, 'current', statuses) === 'selected') cur++;
    }
    for (const k of catalog.suggestedKpis) {
      if (getEffectiveStatus(k.id, 'suggested', statuses) === 'selected') sug++;
    }
    return { cur, sug, total: cur + sug };
  };

  const handleCopyShareableLink = () => {
    if (!apiUrl) return;
    const url = new URL(window.location.href);
    url.searchParams.set('api', apiUrl);
    void navigator.clipboard.writeText(url.toString());
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleStartNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim()) return;
    const finalTitle =
      newTitle.trim() ||
      `Dashboard Review · ${new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
      })}`;
    onCreateSession(finalTitle);
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col">
      {/* Top minimal bar */}
      <header className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 tracking-tight">
              KPI Workspace
            </h1>
            <p className="text-xs text-slate-500">
              {catalog.currentKpis.length} Current · {catalog.suggestedKpis.length} Suggested ·{' '}
              {catalog.dataItems.length} Data Inputs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              mode === 'live'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {mode === 'live' ? (
              <>
                <Cloud className="w-3.5 h-3.5" />
                <span>Google Sheet Connected</span>
              </>
            ) : (
              <>
                <CloudOff className="w-3.5 h-3.5" />
                <span>Local Preview Mode</span>
              </>
            )}
          </div>

          {apiUrl && (
            <button
              type="button"
              onClick={handleCopyShareableLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              title="Copy link with Google Sheet connected for another device"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Share Link</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setDraftApiUrl(apiUrl);
              setShowSheetModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{apiUrl ? 'Sheet Settings' : 'Connect Google Sheet'}</span>
          </button>
        </div>
      </header>

      {connectionError && (
        <div className="mx-auto mt-4 max-w-4xl w-full px-6">
          <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between">
            <span>Google Sheet sync warning: {connectionError} (running with Sheet1 baseline)</span>
            <button
              type="button"
              onClick={onRefreshSessions}
              className="underline font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 flex flex-col gap-6 animate-fade-slide">
        {/* New Session vs Load Session */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* New Session */}
          <form
            onSubmit={handleStartNew}
            className="lg:col-span-5 surface-card surface-card-hover p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Clean Start
              </span>
            </div>

            <div>
              <h2 className="text-lg font-semibold text-slate-900">New Session</h2>
              <p className="text-xs text-slate-500 mt-1">
                Starts with {catalog.currentKpis.length} Current KPIs pre-selected and{' '}
                {catalog.suggestedKpis.length} Suggested KPIs ready for review.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-700">
                Session Name
              </label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Session name"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={!userName.trim() || isLoading}
              className="mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-xs"
            >
              <span>Start Session</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Load Session */}
          <section className="lg:col-span-7 surface-card p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Load Session
                  </h2>
                  <p className="text-xs text-slate-500">
                    Shared cross-device memory from Google Sheets
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onRefreshSessions}
                disabled={isLoading}
                className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                title="Refresh sessions from Google Sheet"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by session name or user..."
                className="w-full pl-9 pr-3.5 py-2 rounded-xl text-xs border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 transition-all"
              />
            </div>

            <div className="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {isLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading sessions from Google Sheet...
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40">
                  <p className="text-xs font-medium text-slate-600">
                    {mode === 'live'
                      ? 'No saved sessions yet in the Sessions tab.'
                      : 'Connect your Google Sheet or start a New Session.'}
                  </p>
                </div>
              ) : (
                filteredSessions.map((session) => {
                  const counts = countSelected(session);
                  const updatedLabel = session.updatedAt
                    ? new Date(session.updatedAt).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';
                  return (
                    <div
                      key={session.sessionId}
                      className="p-3.5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs transition-all flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {session.sessionName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                          <span>By {session.createdBy}</span>
                          <span>·</span>
                          <span>Last: {session.lastModifiedBy}</span>
                          {updatedLabel && (
                            <>
                              <span>·</span>
                              <span>{updatedLabel}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {counts.total} selected
                        </span>
                        <button
                          type="button"
                          disabled={!userName.trim()}
                          onClick={() => onDuplicateSession(session)}
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer transition-colors"
                          title="Duplicate session to compare changes"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!userName.trim()}
                          onClick={() => onLoadSession(session)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition-colors"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Google Sheet Connection Modal */}
      {showSheetModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="surface-card max-w-lg w-full p-6 flex flex-col gap-4 animate-soft-pop">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Connect Google Spreadsheet
              </h3>
              <button
                type="button"
                onClick={() => setShowSheetModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4">
              <li>
                Open your Google Sheet containing{' '}
                <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800">
                  Sheet1
                </code>
                .
              </li>
              <li>
                Go to <strong>Extensions → Apps Script</strong> and paste{' '}
                <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800">
                  google-apps-script/Code.gs
                </code>
                .
              </li>
              <li>
                Click <strong>Deploy → New deployment → Web app</strong> (Execute as:{' '}
                <em>Me</em>, Access: <em>Anyone</em>) and paste the URL below.
              </li>
            </ol>

            <input
              type="url"
              value={draftApiUrl}
              onChange={(e) => setDraftApiUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full px-3.5 py-2.5 rounded-xl text-xs border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onConnectApiUrl('');
                  setShowSheetModal(false);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Use Local Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  onConnectApiUrl(draftApiUrl.trim());
                  setShowSheetModal(false);
                }}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                Save & Connect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
