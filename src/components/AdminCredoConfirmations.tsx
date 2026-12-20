import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  Edit3,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { ensureAdminSessionFromServer, getAdminAuthHeaders } from '../utils/adminPush';

export type CredoAckStatus = 'received' | 'acknowledged' | 'in_development' | 'completed';

export interface CredoConfirmationItem {
  confirmationCode: string;
  event: 'technology.booking.confirmed';
  partner: string;
  sourcePlatform: string;
  dispatchId: string;
  leadId: string;
  confirmedAt: string;
  receivedAt: string;
  ackCallbackUrl?: string;
  client: {
    name: string;
    email: string;
    phone: string;
    companyOrRole?: string;
    location?: string;
  };
  package: {
    domain: 'Technology';
    service: string;
    packageName: string;
    budget: string;
    estimatedValueInr?: number;
    notes?: string;
  };
  status: CredoAckStatus;
  acknowledgedAt?: string;
  inDevelopmentAt?: string;
  completedAt?: string;
  lastSyncedToCredoAt?: string;
  lastAckError?: string;
  internalNotes?: string;
  sourceMethod: 'webhook' | 'pull';
}

interface CredoConfigStatus {
  webhookUrl: string;
  webhookSecretConfigured: boolean;
  partnerApiKeyConfigured: boolean;
  credoBaseUrl: string;
  acceptedEvent: string;
  acceptedDomain: string;
  mode: string;
}

interface AdminCredoConfirmationsProps {
  onToast?: (message: string) => void;
  onCountChange?: (newCount: number, totalCount: number) => void;
}

const STATUS_META: Record<
  CredoAckStatus,
  { label: string; pill: string; dot: string }
> = {
  received: {
    label: 'Received (New)',
    pill: 'bg-red-950/70 text-red-300 border-red-500/40',
    dot: 'bg-[#e61e2b]'
  },
  acknowledged: {
    label: 'Acknowledged',
    pill: 'bg-sky-950/70 text-sky-300 border-sky-500/40',
    dot: 'bg-sky-400'
  },
  in_development: {
    label: 'In Development',
    pill: 'bg-amber-950/70 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400'
  },
  completed: {
    label: 'Completed',
    pill: 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40',
    dot: 'bg-emerald-400'
  }
};

export const AdminCredoConfirmations: React.FC<AdminCredoConfirmationsProps> = ({
  onToast,
  onCountChange
}) => {
  const [confirmations, setConfirmations] = useState<CredoConfirmationItem[]>([]);
  const [config, setConfig] = useState<CredoConfigStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | CredoAckStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedWebhook, setCopiedWebhook] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<CredoConfirmationItem | null>(null);
  const [notesDraft, setNotesDraft] = useState<string>('');
  const [ackNoteDraft, setAckNoteDraft] = useState<string>('');
  const [savingNotes, setSavingNotes] = useState<boolean>(false);

  const onCountChangeRef = React.useRef(onCountChange);
  const lastReportedCountsRef = React.useRef<{ newCount: number; totalCount: number } | null>(null);
  const didInitialLoadRef = React.useRef<boolean>(false);

  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  }, [onCountChange]);

  const reportCounts = useCallback((list: CredoConfirmationItem[]) => {
    const cb = onCountChangeRef.current;
    if (!cb) return;
    const newCount = list.filter((c) => c.status === 'received').length;
    const totalCount = list.length;
    const prev = lastReportedCountsRef.current;
    if (prev && prev.newCount === newCount && prev.totalCount === totalCount) {
      return;
    }
    lastReportedCountsRef.current = { newCount, totalCount };
    cb(newCount, totalCount);
  }, []);

  const notify = useCallback(
    (msg: string) => {
      if (onToast) onToast(msg);
    },
    [onToast]
  );

  const loadConfirmations = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        await ensureAdminSessionFromServer();
        const res = await fetch('/api/admin/credo/confirmations', {
          method: 'GET',
          credentials: 'include',
          headers: getAdminAuthHeaders(),
          cache: 'no-store'
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          setErrorMsg('Credo Tech status API returned a non-JSON response. Please refresh or redeploy.');
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(data?.error || 'Could not load Credo Tech confirmations.');
          return;
        }
        const list: CredoConfirmationItem[] = Array.isArray(data?.confirmations)
          ? data.confirmations
          : [];
        setConfirmations(list);
        if (data?.config) setConfig(data.config);
        reportCounts(list);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Network error loading Credo Tech confirmations.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [reportCounts]
  );

  const handleManualRefresh = useCallback(() => {
    loadConfirmations(false);
  }, [loadConfirmations]);

  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    loadConfirmations(false);
  }, [loadConfirmations]);

  const handlePullMissed = async () => {
    setSyncing(true);
    setErrorMsg(null);
    try {
      await ensureAdminSessionFromServer();
      const res = await fetch('/api/admin/credo/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders()
        },
        body: JSON.stringify({})
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        const msg = data?.error || `Sync failed (HTTP ${res.status})`;
        setErrorMsg(msg);
        notify(msg);
        return;
      }
      const list: CredoConfirmationItem[] = Array.isArray(data?.confirmations)
        ? data.confirmations
        : confirmations;
      setConfirmations(list);
      if (onCountChange) {
        onCountChange(list.filter((c) => c.status === 'received').length, list.length);
      }
      notify(
        `Credo Tech Sync: ${data.added || 0} new, ${data.updated || 0} updated (Technology only${data.ignoredNonTech ? `, ${data.ignoredNonTech} non-Technology excluded` : ''}).`
      );
    } catch (err: any) {
      const msg = err?.message || 'Network error syncing with Credo Tech.';
      setErrorMsg(msg);
      notify(msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleAckStatus = async (
    item: CredoConfirmationItem,
    nextStatus: 'acknowledged' | 'in_development' | 'completed',
    note?: string
  ) => {
    setBusyCode(item.confirmationCode);
    setErrorMsg(null);
    try {
      await ensureAdminSessionFromServer();
      const res = await fetch('/api/admin/credo/acknowledge', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders()
        },
        body: JSON.stringify({
          confirmationCode: item.confirmationCode,
          status: nextStatus,
          note: note?.trim() || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.confirmation) {
        const msg = data?.error || 'Failed to update confirmation status.';
        setErrorMsg(msg);
        notify(msg);
        return;
      }
      const updatedItem = data.confirmation as CredoConfirmationItem;
      setConfirmations((prev) => {
        const next = prev.map((c) =>
          c.confirmationCode === updatedItem.confirmationCode ? updatedItem : c
        );
        if (onCountChange) {
          onCountChange(next.filter((c) => c.status === 'received').length, next.length);
        }
        return next;
      });
      if (selectedItem?.confirmationCode === updatedItem.confirmationCode) {
        setSelectedItem(updatedItem);
      }
      if (data.syncedToCredo) {
        notify(`Updated ${item.confirmationCode} to "${STATUS_META[nextStatus].label}" and synced back to Credo Tech.`);
      } else {
        notify(data.error || `Updated ${item.confirmationCode} locally to "${STATUS_META[nextStatus].label}".`);
      }
    } catch (err: any) {
      notify(err?.message || 'Error updating Credo confirmation status.');
    } finally {
      setBusyCode(null);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedItem) return;
    setSavingNotes(true);
    try {
      await ensureAdminSessionFromServer();
      const res = await fetch('/api/admin/credo/notes', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders()
        },
        body: JSON.stringify({
          confirmationCode: selectedItem.confirmationCode,
          internalNotes: notesDraft
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.confirmation) {
        const updated = data.confirmation as CredoConfirmationItem;
        setConfirmations((prev) =>
          prev.map((c) => (c.confirmationCode === updated.confirmationCode ? updated : c))
        );
        setSelectedItem(updated);
        notify('Internal engineering notes saved.');
      } else {
        notify(data?.error || 'Could not save notes.');
      }
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDelete = async (item: CredoConfirmationItem) => {
    setBusyCode(item.confirmationCode);
    try {
      await ensureAdminSessionFromServer();
      const res = await fetch(
        `/api/admin/credo/confirmations?confirmationCode=${encodeURIComponent(item.confirmationCode)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: getAdminAuthHeaders()
        }
      );
      if (res.ok) {
        setConfirmations((prev) => {
          const next = prev.filter((c) => c.confirmationCode !== item.confirmationCode);
          if (onCountChange) {
            onCountChange(next.filter((c) => c.status === 'received').length, next.length);
          }
          return next;
        });
        if (selectedItem?.confirmationCode === item.confirmationCode) {
          setSelectedItem(null);
        }
        notify(`Removed Credo Tech record ${item.confirmationCode}.`);
      }
    } finally {
      setBusyCode(null);
    }
  };

  const copyWebhookUrl = () => {
    const url = config?.webhookUrl || 'https://tbaonline.online/api/credo-webhook';
    navigator.clipboard.writeText(url);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const counts = useMemo(() => {
    return {
      all: confirmations.length,
      received: confirmations.filter((c) => c.status === 'received').length,
      acknowledged: confirmations.filter((c) => c.status === 'acknowledged').length,
      in_development: confirmations.filter((c) => c.status === 'in_development').length,
      completed: confirmations.filter((c) => c.status === 'completed').length
    };
  }, [confirmations]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return confirmations
      .filter((c) => statusFilter === 'all' || c.status === statusFilter)
      .filter(
        (c) =>
          !q ||
          c.confirmationCode.toLowerCase().includes(q) ||
          c.client.name.toLowerCase().includes(q) ||
          c.client.email.toLowerCase().includes(q) ||
          c.client.phone.toLowerCase().includes(q) ||
          (c.client.companyOrRole || '').toLowerCase().includes(q) ||
          (c.client.location || '').toLowerCase().includes(q) ||
          c.package.packageName.toLowerCase().includes(q) ||
          c.package.service.toLowerCase().includes(q)
      );
  }, [confirmations, statusFilter, searchQuery]);

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header & Partner Controls */}
      <div className="obsidian-card rounded-2xl border border-neutral-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-red-950/60 border border-red-600/40 text-[#e61e2b] flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  Credo Tech — Technology Bookings
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-950/70 text-sky-300 border border-sky-500/40">
                  ONE-WAY • TECHNOLOGY ONLY
                </span>
              </div>
              <p className="text-xs text-neutral-400 font-mono leading-relaxed">
                Verified booking confirmations dispatched from credotech.in (<code className="text-sky-300">technology.booking.confirmed</code>). Non-Technology sectors are strictly excluded.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePullMissed}
              disabled={syncing}
              className="px-4 py-2.5 rounded-xl bg-[#e61e2b] hover:bg-red-500 disabled:opacity-60 text-white text-xs font-mono font-bold flex items-center gap-2 shadow-lg shadow-red-600/25 transition-all cursor-pointer active:scale-95"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{syncing ? 'Pulling...' : 'Pull Missed Confirmations'}</span>
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={loading}
              className="px-3.5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white text-xs font-mono flex items-center gap-1.5 cursor-pointer"
              title="Manually reload saved Credo Tech bookings"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Safe Configuration Status Grid (Never exposes secrets) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-4 border-t border-neutral-800/80 text-xs font-mono">
          <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800 space-y-1">
            <div className="text-[10px] uppercase text-neutral-500 flex items-center justify-between">
              <span>Webhook Endpoint</span>
              <button
                type="button"
                onClick={copyWebhookUrl}
                className="text-neutral-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedWebhook ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="text-neutral-200 truncate text-[11px]">
              {config?.webhookUrl || 'https://tbaonline.online/api/credo-webhook'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800 space-y-1">
            <div className="text-[10px] uppercase text-neutral-500">TBA_WEBHOOK_SECRET</div>
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  !config
                    ? loading
                      ? 'bg-neutral-500 animate-pulse'
                      : 'bg-rose-400'
                    : config.webhookSecretConfigured
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />
              <span
                className={
                  !config
                    ? loading
                      ? 'text-neutral-400'
                      : 'text-rose-300'
                    : config.webhookSecretConfigured
                    ? 'text-emerald-300 font-bold'
                    : 'text-amber-300'
                }
              >
                {!config
                  ? loading
                    ? 'Checking...'
                    : 'Status Unavailable'
                  : config.webhookSecretConfigured
                  ? 'Configured (HMAC-SHA256)'
                  : 'Not Set in Env'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800 space-y-1">
            <div className="text-[10px] uppercase text-neutral-500">TBA_PARTNER_API_KEY</div>
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  !config
                    ? loading
                      ? 'bg-neutral-500 animate-pulse'
                      : 'bg-rose-400'
                    : config.partnerApiKeyConfigured
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />
              <span
                className={
                  !config
                    ? loading
                      ? 'text-neutral-400'
                      : 'text-rose-300'
                    : config.partnerApiKeyConfigured
                    ? 'text-emerald-300 font-bold'
                    : 'text-amber-300'
                }
              >
                {!config
                  ? loading
                    ? 'Checking...'
                    : 'Status Unavailable'
                  : config.partnerApiKeyConfigured
                  ? 'Configured (Sync Ready)'
                  : 'Not Set in Env'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800 space-y-1">
            <div className="text-[10px] uppercase text-neutral-500 flex items-center gap-1">
              <Globe className="w-3 h-3" />
              <span>CREDO_BASE_URL</span>
            </div>
            <div className="text-neutral-300 truncate text-[11px]">
              {config?.credoBaseUrl || 'https://ais-pre-hsukjgil3igudzcflotkzw-948184258135.asia-east1.run.app'}
            </div>
          </div>
        </div>

        {/* Error notice if any */}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-mono">
            {errorMsg}
          </div>
        )}

        {/* Filters & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-neutral-800/80">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: `All (${counts.all})` },
                { key: 'received', label: `Received (${counts.received})` },
                { key: 'acknowledged', label: `Acknowledged (${counts.acknowledged})` },
                { key: 'in_development', label: `In Development (${counts.in_development})` },
                { key: 'completed', label: `Completed (${counts.completed})` }
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-neutral-800 text-white border-neutral-600 font-semibold'
                    : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search code, client, package..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#e61e2b]"
            />
          </div>
        </div>
      </div>

      {/* Confirmations List */}
      {loading && confirmations.length === 0 ? (
        <div className="obsidian-card rounded-2xl border border-neutral-800 py-14 text-center space-y-2">
          <Loader2 className="w-7 h-7 animate-spin text-[#e61e2b] mx-auto" />
          <div className="text-xs font-mono text-neutral-400">Loading Credo Tech confirmations...</div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="obsidian-card rounded-2xl border border-dashed border-neutral-800 py-14 px-4 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-neutral-600 mx-auto" />
          <div className="text-sm font-bold text-white">No Credo Tech Technology Confirmations Yet</div>
          <p className="text-xs font-mono text-neutral-500 max-w-md mx-auto">
            Incoming <code className="text-neutral-300">technology.booking.confirmed</code> webhooks from credotech.in appear here automatically, or click &quot;Pull Missed Confirmations&quot; to sync missed records.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const meta = STATUS_META[item.status] || STATUS_META.received;
            const isBusy = busyCode === item.confirmationCode;

            return (
              <div
                key={item.confirmationCode}
                className="obsidian-card rounded-2xl border border-neutral-800 hover:border-neutral-700 p-5 space-y-4 flex flex-col justify-between transition-all"
              >
                <div className="space-y-3">
                  {/* Top Row: Code & Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-red-950/50 border border-red-600/40 text-[#ff4d5a] font-mono text-xs font-bold">
                        #{item.confirmationCode}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-400 text-[10px] font-mono uppercase">
                        {item.sourceMethod === 'pull' ? 'Pulled' : 'Webhook'}
                      </span>
                    </div>

                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold border flex items-center gap-1.5 ${meta.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                      <span>{meta.label}</span>
                    </span>
                  </div>

                  {/* Package Title & Budget */}
                  <div className="p-3.5 rounded-xl bg-neutral-900/70 border border-neutral-800/90 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase text-sky-400 font-semibold">
                          {item.package.domain} • {item.package.service}
                        </div>
                        <h3 className="text-base font-bold text-white leading-snug mt-0.5">
                          {item.package.packageName}
                        </h3>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono font-bold text-emerald-400">
                          {item.package.budget}
                        </div>
                        {typeof item.package.estimatedValueInr === 'number' && (
                          <div className="text-[10px] font-mono text-neutral-400">
                            Est. ₹{item.package.estimatedValueInr.toLocaleString('en-IN')}
                          </div>
                        )}
                      </div>
                    </div>

                    {item.package.notes && (
                      <p className="text-xs text-neutral-300 leading-relaxed pt-1 border-t border-neutral-800/80 line-clamp-3">
                        {item.package.notes}
                      </p>
                    )}
                  </div>

                  {/* Client Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-neutral-300">
                    <div className="flex items-center gap-2 truncate">
                      <UserCheck className="w-3.5 h-3.5 text-[#e61e2b] shrink-0" />
                      <span className="truncate font-semibold text-white">
                        {item.client.name}
                        {item.client.companyOrRole ? ` (${item.client.companyOrRole})` : ''}
                      </span>
                    </div>
                    {item.client.email && (
                      <div className="flex items-center gap-2 truncate text-neutral-400">
                        <Mail className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span className="truncate">{item.client.email}</span>
                      </div>
                    )}
                    {item.client.phone && (
                      <div className="flex items-center gap-2 truncate text-neutral-400">
                        <Phone className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span>{item.client.phone}</span>
                      </div>
                    )}
                    {item.client.location && (
                      <div className="flex items-center gap-2 truncate text-neutral-400">
                        <MapPin className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span className="truncate">{item.client.location}</span>
                      </div>
                    )}
                  </div>

                  {/* Timestamps & Sync status */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-500">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Confirmed {formatDate(item.confirmedAt)}
                    </span>
                    {item.lastSyncedToCredoAt ? (
                      <span className="text-emerald-400">
                        Synced to Credo ({formatDate(item.lastSyncedToCredoAt)})
                      </span>
                    ) : item.lastAckError ? (
                      <span className="text-amber-400 truncate max-w-[260px]" title={item.lastAckError}>
                        {item.lastAckError}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-neutral-800/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy || item.status === 'acknowledged'}
                      onClick={() => handleAckStatus(item, 'acknowledged')}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-950/60 hover:bg-sky-900/70 disabled:opacity-45 text-sky-300 border border-sky-500/40 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Acknowledge</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || item.status === 'in_development'}
                      onClick={() => handleAckStatus(item, 'in_development')}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 disabled:opacity-45 text-amber-300 border border-amber-500/40 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Code2 className="w-3 h-3" />
                      <span>In Dev</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || item.status === 'completed'}
                      onClick={() => handleAckStatus(item, 'completed')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-45 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Completed</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItem(item);
                        setNotesDraft(item.internalNotes || '');
                        setAckNoteDraft('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                      className="p-1.5 rounded-lg bg-neutral-900 hover:bg-rose-950/60 border border-neutral-800 text-neutral-500 hover:text-rose-400 cursor-pointer"
                      title="Delete confirmation record"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Details & Status Update Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl obsidian-card border border-neutral-800 p-6 space-y-5 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-neutral-800 pb-4">
              <div>
                <span className="text-[10px] font-mono text-[#e61e2b] uppercase tracking-wider">
                  Credo Tech Confirmation • #{selectedItem.confirmationCode}
                </span>
                <h3 className="text-xl font-bold text-white mt-1">{selectedItem.client.name}</h3>
                <div className="text-xs font-mono text-neutral-400">
                  {selectedItem.client.email}
                  {selectedItem.client.phone ? ` • ${selectedItem.client.phone}` : ''}
                  {selectedItem.client.companyOrRole ? ` • ${selectedItem.client.companyOrRole}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                <span className="text-neutral-500 block mb-1">Domain</span>
                <span className="text-sky-400 font-bold">{selectedItem.package.domain}</span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                <span className="text-neutral-500 block mb-1">Budget</span>
                <span className="text-emerald-400 font-bold">{selectedItem.package.budget}</span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                <span className="text-neutral-500 block mb-1">Lead ID</span>
                <span className="text-neutral-200 truncate block">{selectedItem.leadId || '—'}</span>
              </div>
              <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                <span className="text-neutral-500 block mb-1">Dispatch ID</span>
                <span className="text-neutral-200 truncate block">{selectedItem.dispatchId || '—'}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-neutral-900/50 border border-neutral-800 space-y-1.5">
              <div className="text-[11px] font-mono uppercase text-neutral-400">
                Package &amp; Requirements
              </div>
              <div className="text-sm font-bold text-white">{selectedItem.package.packageName}</div>
              <div className="text-xs font-mono text-neutral-400">{selectedItem.package.service}</div>
              <p className="text-xs sm:text-sm text-neutral-200 whitespace-pre-wrap pt-2">
                {selectedItem.package.notes || 'No extra requirement notes included.'}
              </p>
            </div>

            {/* Outbound Credo Status Update with Optional Note */}
            <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800 space-y-3">
              <div className="text-xs font-mono uppercase text-neutral-300 font-bold">
                Send Status Update Back to Credo Tech
              </div>
              <input
                type="text"
                placeholder="Optional note for Credo Tech (e.g. Architecture kickoff scheduled)..."
                value={ackNoteDraft}
                onChange={(e) => setAckNoteDraft(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
              />
              <div className="flex flex-wrap gap-2">
                {(['acknowledged', 'in_development', 'completed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyCode === selectedItem.confirmationCode}
                    onClick={() => handleAckStatus(selectedItem, st, ackNoteDraft)}
                    className={`px-3 py-2 rounded-xl text-xs font-mono font-bold border cursor-pointer transition-all ${
                      selectedItem.status === st
                        ? 'bg-[#e61e2b] text-white border-red-500'
                        : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border-neutral-700'
                    }`}
                  >
                    Set {STATUS_META[st].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Internal TBA Notes */}
            <div>
              <label className="block text-xs font-mono uppercase text-neutral-400 mb-2">
                Internal Engineering Notes (Private to Tech Base Axis)
              </label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                className="w-full p-3 bg-neutral-900 border border-neutral-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
              />
              <div className="flex justify-end gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={savingNotes}
                  className="px-4 py-2 rounded-xl bg-[#e61e2b] hover:bg-red-500 text-white text-xs font-mono font-bold cursor-pointer"
                >
                  {savingNotes ? 'Saving...' : 'Save Internal Notes'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
