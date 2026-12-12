import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSimad } from '../../context/SimadContext';
import { DesaItem, NavRoute } from '../../types/simad';
import { formatLocalDateTime } from '../../utils/dateHelper';
import {
  checkVillageDomains,
  fetchSidDirectory,
  getSafeExternalUrl,
  normalizeDomainHost,
  SID_DIRECTORY_URL,
} from '../../utils/sidDirectory';

interface TrackingWebsiteDesaViewProps {
  onNavigate?: (route: NavRoute) => void;
  onOpenWebsiteMaintenance?: (desaId: number) => void;
}

const EMBLEM_TONES = [
  'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  'bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
  'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
];

function getDesaInitials(namaDesa: string): string {
  const clean = namaDesa.replace(/^(desa|kelurahan|kel\.)\s+/i, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase() || 'DS';
}

function getEmblemTone(kecamatan: string, syncStatus: DesaItem['opendata_sync']): string {
  if (syncStatus === 'pending') return 'bg-amber-100/80 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700';
  if (syncStatus === 'belum') return 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
  let hash = 0;
  for (let i = 0; i < kecamatan.length; i++) {
    hash = (hash * 31 + kecamatan.charCodeAt(i)) | 0;
  }
  return EMBLEM_TONES[Math.abs(hash) % EMBLEM_TONES.length];
}

const DesaEmblem: React.FC<{ namaDesa: string; kecamatan: string; status: DesaItem['opendata_sync'] }> = ({
  namaDesa,
  kecamatan,
  status,
}) => {
  const tone = getEmblemTone(kecamatan, status);
  const initials = getDesaInitials(namaDesa);
  return (
    <div
      className={`w-11 h-11 rounded-lg border flex flex-col items-center justify-center shrink-0 select-none ${tone}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 opacity-75 mb-0.5" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3L4 6.5v5.2c0 4.5 3.4 8.2 8 9.3 4.6-1.1 8-4.8 8-9.3V6.5L12 3z" />
      </svg>
      <span className="text-[10px] font-bold leading-none tracking-tight">{initials}</span>
    </div>
  );
};

export const TrackingWebsiteDesaView: React.FC<TrackingWebsiteDesaViewProps> = ({
  onOpenWebsiteMaintenance,
}) => {
  const {
    desaList,
    websiteSyncAlerts,
    sidDirectoryLastSyncedAt,
    updateDesa,
    syncDesaFromDirectory,
    applyDomainCheckResults,
  } = useSimad();
  const { canAccessRoute, currentProfile } = useAuth();

  const [search, setSearch] = useState('');
  const [selectedKec, setSelectedKec] = useState('semua');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'sinkron' | 'pending' | 'belum'>('semua');
  const [groupByKecamatan, setGroupByKecamatan] = useState(false);
  const [perPage, setPerPage] = useState<12 | 24 | 48>(24);
  const [page, setPage] = useState(1);

  const [syncingDir, setSyncingDir] = useState(false);
  const [checkingIds, setCheckingIds] = useState<Set<number>>(new Set());
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
    detail?: string;
  } | null>(null);

  const autoSyncTriggeredRef = useRef(false);
  const canOpenMaintenance = canAccessRoute('website-maintenance') && Boolean(onOpenWebsiteMaintenance);
  const isProgrammer = currentProfile?.role === 'programmer';

  const handleSyncDirectory = async (forceRefresh: boolean) => {
    if (syncingDir) return;
    setSyncingDir(true);
    if (forceRefresh) setNotice(null);
    try {
      const response = await fetchSidDirectory(forceRefresh);
      const summary = syncDesaFromDirectory(response.items, response.fetchedAt);
      const alertInfo =
        summary.pendingAlerts > 0
          ? `${summary.pendingAlerts} desa berstatus pending/belum sinkron otomatis masuk notifikasi Programmer.`
          : 'Tidak ada kendala sinkronisasi baru yang terdeteksi.';
      setNotice({
        tone: response.warning || summary.pendingAlerts > 0 ? 'warning' : 'success',
        text: `Sinkronisasi direktori selesai (${response.total} desa dimuat · ${summary.matched} diperbarui, ${summary.imported} ditambahkan).`,
        detail: response.warning ? `${response.warning} ${alertInfo}` : alertInfo,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengambil data dari sid.clasnet.co.id/direktori-desa.';
      setNotice({
        tone: 'error',
        text: 'Sinkronisasi direktori SID belum berhasil.',
        detail: `${msg} Data desa lokal tetap ditampilkan dan Anda dapat mencoba sinkron ulang.`,
      });
    } finally {
      setSyncingDir(false);
    }
  };

  // Initial lightweight sync from sid.clasnet.co.id once if directory hasn't been synced yet
  useEffect(() => {
    if (autoSyncTriggeredRef.current) return;
    const alreadySynced = desaList.some((d) => d.sid_synced_from_directory);
    if (!alreadySynced) {
      autoSyncTriggeredRef.current = true;
      void handleSyncDirectory(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    let sinkron = 0;
    let pending = 0;
    let belum = 0;
    const kecMap = new Map<string, { total: number; pending: number }>();
    for (const d of desaList) {
      if (d.opendata_sync === 'sinkron') sinkron++;
      else if (d.opendata_sync === 'pending') pending++;
      else belum++;
      const cur = kecMap.get(d.kecamatan) ?? { total: 0, pending: 0 };
      cur.total++;
      if (d.opendata_sync === 'pending') cur.pending++;
      kecMap.set(d.kecamatan, cur);
    }
    const kecamatanOptions = Array.from(kecMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return { total: desaList.length, sinkron, pending, belum, kecamatanOptions };
  }, [desaList]);

  const activeAlertCount = useMemo(
    () => websiteSyncAlerts.filter((a) => !a.resolved).length,
    [websiteSyncAlerts]
  );

  const filteredDesa = useMemo(() => {
    const q = search.trim().toLowerCase();
    return desaList
      .filter((d) => {
        if (selectedKec !== 'semua' && d.kecamatan !== selectedKec) return false;
        if (statusFilter !== 'semua' && d.opendata_sync !== statusFilter) return false;
        if (
          q &&
          !d.nama_desa.toLowerCase().includes(q) &&
          !d.kecamatan.toLowerCase().includes(q) &&
          !d.domain.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const kecCmp = a.kecamatan.localeCompare(b.kecamatan);
        if (kecCmp !== 0) return kecCmp;
        return a.nama_desa.localeCompare(b.nama_desa);
      });
  }, [desaList, search, selectedKec, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, selectedKec, statusFilter, perPage]);

  const totalPages = Math.max(1, Math.ceil(filteredDesa.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * perPage;
  const visibleDesa = useMemo(
    () => filteredDesa.slice(pageStart, pageStart + perPage),
    [filteredDesa, pageStart, perPage]
  );

  const groupedVisible = useMemo(() => {
    if (!groupByKecamatan) return null;
    const map = new Map<string, DesaItem[]>();
    for (const d of visibleDesa) {
      const list = map.get(d.kecamatan) ?? [];
      list.push(d);
      map.set(d.kecamatan, list);
    }
    return Array.from(map.entries());
  }, [groupByKecamatan, visibleDesa]);

  const handleCheckSingle = async (desa: DesaItem) => {
    const host = normalizeDomainHost(desa.domain);
    const nowLabel = formatLocalDateTime();
    if (!host) {
      updateDesa(desa.id, {
        opendata_sync: 'belum',
        last_checked: nowLabel,
        domain_http_status: null,
        sync_reason: 'Domain website desa belum terdaftar.',
      });
      setNotice({
        tone: 'warning',
        text: `${desa.nama_desa} belum memiliki domain website.`,
      });
      return;
    }

    setCheckingIds((prev) => new Set(prev).add(desa.id));
    try {
      const results = await checkVillageDomains([host]);
      const first = results[0];
      if (!first) throw new Error('Tidak ada hasil pengecekan dari server.');
      applyDomainCheckResults(results, [desa.id]);
      setNotice({
        tone: first.reachable ? 'success' : 'warning',
        text: first.reachable
          ? `${desa.nama_desa} aktif dan sinkron.`
          : `${desa.nama_desa} berubah menjadi Pending (tidak sinkron).`,
        detail: first.reachable
          ? `${first.domain} · ${first.reason}`
          : `${first.domain} · ${first.reason}. Notifikasi otomatis telah dikirim ke Programmer.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan cek domain.';
      setNotice({
        tone: 'error',
        text: `Pengecekan ${desa.nama_desa} gagal dijalankan.`,
        detail: msg,
      });
    } finally {
      setCheckingIds((prev) => {
        const next = new Set(prev);
        next.delete(desa.id);
        return next;
      });
    }
  };

  const handleCheckVisibleBatch = async () => {
    if (batchProgress) return;
    const candidates = visibleDesa.filter((d) => Boolean(normalizeDomainHost(d.domain))).slice(0, 24);
    if (candidates.length === 0) {
      setNotice({
        tone: 'warning',
        text: 'Tidak ada desa berdomain aktif pada halaman ini untuk diperiksa.',
      });
      return;
    }

    setBatchProgress({ done: 0, total: candidates.length });
    setNotice(null);
    let totalActive = 0;
    let totalPending = 0;
    const chunkSize = 8;

    try {
      for (let i = 0; i < candidates.length; i += chunkSize) {
        const chunk = candidates.slice(i, i + chunkSize);
        const ids = chunk.map((c) => c.id);
        setCheckingIds(new Set(ids));
        const uniqueHosts = Array.from(new Set(chunk.map((c) => normalizeDomainHost(c.domain))));
        const results = await checkVillageDomains(uniqueHosts);
        const stats = applyDomainCheckResults(results, ids);
        totalActive += stats.active;
        totalPending += stats.pending;
        setBatchProgress({ done: Math.min(i + chunk.length, candidates.length), total: candidates.length });
      }

      setNotice({
        tone: totalPending > 0 ? 'warning' : 'success',
        text: `Pengecekan selesai untuk ${candidates.length} domain (${totalActive} aktif, ${totalPending} pending).`,
        detail:
          totalPending > 0
            ? `${totalPending} website bermasalah/tidak aktif otomatis ditandai Pending dan notifikasi dikirim ke Programmer.`
            : 'Semua domain yang diperiksa dapat diakses dengan baik.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Koneksi pengecekan terputus.';
      setNotice({
        tone: 'error',
        text: 'Pengecekan massal terhenti sebelum selesai.',
        detail: msg,
      });
    } finally {
      setCheckingIds(new Set());
      setBatchProgress(null);
    }
  };

  const handleManualStatusChange = (desa: DesaItem, nextStatus: DesaItem['opendata_sync']) => {
    const nowLabel = formatLocalDateTime();
    const reason =
      nextStatus === 'sinkron'
        ? 'Ditandai sinkron secara manual.'
        : nextStatus === 'pending'
          ? 'Ditandai Pending / perlu perbaikan sinkronisasi secara manual.'
          : 'Website belum terdaftar atau belum disinkronkan.';
    updateDesa(desa.id, {
      opendata_sync: nextStatus,
      last_sync: nextStatus === 'belum' ? 'Belum Sinkron' : nowLabel,
      last_checked: nowLabel,
      sync_reason: reason,
    });
    if (nextStatus === 'pending') {
      setNotice({
        tone: 'warning',
        text: `${desa.nama_desa} diubah ke status Pending.`,
        detail: 'Notifikasi perbaikan & sinkronisasi otomatis dikirim ke role Programmer.',
      });
    }
  };

  const renderDesaCard = (desa: DesaItem) => {
    const isChecking = checkingIds.has(desa.id);
    const isPending = desa.opendata_sync === 'pending';
    const isSinkron = desa.opendata_sync === 'sinkron';
    const safeUrl = getSafeExternalUrl(desa.domain);
    const displayHost = normalizeDomainHost(desa.domain);
    const devLabel =
      desa.sid_developer === 'clasnet'
        ? 'Clasnet'
        : desa.sid_developer
          ? desa.sid_developer.charAt(0).toUpperCase() + desa.sid_developer.slice(1)
          : null;

    return (
      <article
        key={desa.id}
        className={`flex flex-col rounded-xl border transition-colors duration-150 overflow-hidden ${
          isPending
            ? 'bg-amber-50/25 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800 hover:border-amber-400 dark:hover:border-amber-700'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div className="p-4 flex-1 flex flex-col gap-3">
          {/* Header: Village emblem + title + quiet kecamatan/population line */}
          <div className="flex items-start gap-3 min-w-0">
            <DesaEmblem
              namaDesa={desa.nama_desa}
              kecamatan={desa.kecamatan}
              status={desa.opendata_sync}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">
                  {desa.nama_desa}
                </h3>
                {typeof desa.sid_stars === 'number' && desa.sid_stars > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-600 dark:text-amber-400 tabular-nums shrink-0"
                    title={`Indeks kelengkapan ${desa.sid_stars} dari 5`}
                  >
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {desa.sid_stars}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                Kec. {desa.kecamatan}
                {desa.penduduk_label && desa.penduduk_label !== '0' && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{desa.penduduk_label} jiwa</span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Explicit status label (icon + text, unboxed typography — no pill soup) */}
          <div className="flex items-center justify-between gap-2 text-xs">
            {isSinkron && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Sinkron
              </span>
            )}
            {isPending && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                Pending · Gagal Sync
              </span>
            )}
            {!isSinkron && !isPending && (
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
                <Globe className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" />
                Belum Terdaftar
              </span>
            )}
            {typeof desa.domain_http_status === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  desa.domain_http_status >= 200 && desa.domain_http_status < 400
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                HTTP {desa.domain_http_status}
              </span>
            )}
          </div>

          {/* Clickable domain link */}
          <div className="min-w-0">
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={`Buka website ${desa.nama_desa}`}
                className={`inline-flex items-center gap-1.5 max-w-full font-mono text-xs hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                  isPending ? 'text-amber-900 dark:text-amber-300' : 'text-blue-700 dark:text-blue-400'
                }`}
              >
                <span className="truncate">{displayHost}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" />
              </a>
            ) : (
              <span className="text-xs text-slate-400 dark:text-slate-500">Domain website belum dikonfigurasi</span>
            )}
          </div>

          {/* Quiet inline metadata separated by dot */}
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums leading-relaxed">
            <span>Cek: {desa.last_checked || desa.last_sync || '-'}</span>
            {desa.sid_db_status && (
              <>
                <span aria-hidden="true"> · </span>
                <span className={desa.sid_db_status === 'sudah' ? 'text-slate-600 dark:text-slate-300' : 'text-amber-700 dark:text-amber-400'}>
                  DB SID {desa.sid_db_status === 'sudah' ? 'Ada' : 'Belum'}
                </span>
              </>
            )}
            {devLabel && (
              <>
                <span aria-hidden="true"> · </span>
                <span>{devLabel}</span>
              </>
            )}
          </div>
        </div>

        {/* Warning explanation strip strictly for Pending cards */}
        {isPending && (
          <div className="px-4 py-2 bg-amber-100/60 dark:bg-amber-950/60 border-t border-amber-200/80 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 leading-snug">
            {desa.sync_reason || 'Sinkronisasi terputus atau domain tidak merespons. Perlu dicek Programmer.'}
          </div>
        )}

        {/* Footer actions */}
        <div
          className={`px-4 py-2.5 border-t flex items-center justify-between gap-2 ${
            isPending
              ? 'border-amber-200/80 dark:border-amber-800/80 bg-white/70 dark:bg-slate-900/70'
              : 'border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-700 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Buka
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              disabled={isChecking || Boolean(batchProgress)}
              onClick={() => void handleCheckSingle(desa)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isChecking ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              {isChecking ? 'Cek...' : 'Cek Ulang'}
            </button>
            {isPending && canOpenMaintenance && onOpenWebsiteMaintenance && (
              <button
                type="button"
                onClick={() => onOpenWebsiteMaintenance(desa.id)}
                title="Tindaklanjuti di Website Maintenance"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200/80 dark:hover:bg-amber-900/70 border border-amber-300 dark:border-amber-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Wrench className="w-3 h-3" />
                Perbaiki
              </button>
            )}
          </div>

          <select
            aria-label={`Ubah status sinkronisasi ${desa.nama_desa}`}
            value={desa.opendata_sync}
            onChange={(e) =>
              handleManualStatusChange(desa, e.target.value as DesaItem['opendata_sync'])
            }
            className="px-2 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <option value="sinkron">Sinkron</option>
            <option value="pending">Pending</option>
            <option value="belum">Belum</option>
          </select>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Tracking Website Desa
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Direktori portal desa terhubung dengan{' '}
            <a
              href={SID_DIRECTORY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 dark:text-blue-400 hover:underline font-medium inline-flex items-center gap-1"
            >
              sid.clasnet.co.id/direktori-desa
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {sidDirectoryLastSyncedAt && (
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {' '}
                · Sinkron terakhir {sidDirectoryLastSyncedAt}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={Boolean(batchProgress) || syncingDir || visibleDesa.length === 0}
            onClick={() => void handleCheckVisibleBatch()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {batchProgress ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            ) : (
              <Globe className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            )}
            {batchProgress
              ? `Mengecek ${batchProgress.done}/${batchProgress.total}...`
              : 'Cek Status Domain'}
          </button>
          <button
            type="button"
            disabled={syncingDir || Boolean(batchProgress)}
            onClick={() => void handleSyncDirectory(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {syncingDir ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {syncingDir ? 'Menyinkronkan...' : 'Sinkron Direktori SID'}
          </button>
        </div>
      </div>

      {/* Programmer Active Alert Strip (clean single hairline container) */}
      {isProgrammer && activeAlertCount > 0 && statusFilter !== 'pending' && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-sm text-amber-950 dark:text-amber-200">
            <BellRing className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Ada <strong className="tabular-nums">{activeAlertCount} website desa</strong> berstatus
              Pending atau tidak sinkron yang menunggu pemeriksaan Anda.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Tampilkan yang Pending
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 text-sm ${
            notice.tone === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : notice.tone === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="min-w-0">
            <div className="font-semibold text-xs sm:text-sm">{notice.text}</div>
            {notice.detail && <p className="text-xs opacity-90 mt-0.5">{notice.detail}</p>}
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Flat Single-Surface KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {(
          [
            { key: 'semua', label: 'Total Desa', value: counts.total, tone: 'text-slate-900 dark:text-slate-100', sub: `${counts.kecamatanOptions.length} kecamatan` },
            { key: 'sinkron', label: 'Sinkron Aktif', value: counts.sinkron, tone: 'text-emerald-700 dark:text-emerald-400', sub: 'Domain dapat diakses' },
            { key: 'pending', label: 'Pending / Gagal Sync', value: counts.pending, tone: 'text-amber-700 dark:text-amber-400', sub: 'Notifikasi ke Programmer' },
            { key: 'belum', label: 'Belum Terdaftar', value: counts.belum, tone: 'text-slate-600 dark:text-slate-300', sub: 'Belum ada domain web' },
          ] as const
        ).map((item) => {
          const isSelected = statusFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                isSelected ? 'bg-slate-50 dark:bg-slate-800/70' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</div>
              <div className={`text-2xl font-bold mt-1 tabular-nums font-mono-tabular ${item.tone}`}>
                {item.value}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label htmlFor="trk-search-input" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Cari Desa, Kecamatan, atau Domain
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="trk-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Contoh: banjarkulon, susukan, .desa.id"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="trk-kec-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Kecamatan
            </label>
            <select
              id="trk-kec-select"
              value={selectedKec}
              onChange={(e) => setSelectedKec(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <option value="semua">Semua Kecamatan ({counts.kecamatanOptions.length})</option>
              {counts.kecamatanOptions.map(([kec, stat]) => (
                <option key={kec} value={kec}>
                  {kec} ({stat.total}
                  {stat.pending > 0 ? ` · ${stat.pending} pending` : ''})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Status Sinkronisasi</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'semua', label: 'Semua' },
                  { id: 'sinkron', label: 'Sinkron' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'belum', label: 'Belum' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Menampilkan {filteredDesa.length === 0 ? 0 : pageStart + 1}–
            {Math.min(pageStart + perPage, filteredDesa.length)} dari {filteredDesa.length} desa
          </span>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setGroupByKecamatan((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                groupByKecamatan
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Kelompokkan per Kecamatan
            </button>

            <label className="inline-flex items-center gap-1.5">
              <span>Per halaman</span>
              <select
                value={perPage}
                onChange={(e) => setPerPage(Number(e.target.value) as 12 | 24 | 48)}
                className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums"
              >
                <option value={12}>12</option>
                <option value={24}>24</option>
                <option value={48}>48</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Loading Skeleton (only when syncing and list is very empty) */}
      {syncingDir && desaList.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 h-44 flex flex-col justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
              </div>
              <div className="h-3 w-3/4 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-8 w-full bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : visibleDesa.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-12 px-6 text-center space-y-3">
          <Globe className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tidak ada desa yang sesuai filter
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Coba ubah kata kunci pencarian, pilih kecamatan lain, atau kembalikan filter status ke Semua.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedKec('semua');
              setStatusFilter('semua');
            }}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
          >
            Reset Filter
          </button>
        </div>
      ) : groupedVisible ? (
        <div className="space-y-7">
          {groupedVisible.map(([kec, items]) => {
            const pendingInGroup = items.filter((d) => d.opendata_sync === 'pending').length;
            return (
              <section key={kec} className="space-y-3">
                <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Kecamatan {kec}</h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {items.length} desa
                    {pendingInGroup > 0 && (
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        {' '}
                        · {pendingInGroup} pending
                      </span>
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {items.map(renderDesaCard)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleDesa.map(renderDesaCard)}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 pt-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Halaman {safePage} dari {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => {
                setPage((p) => Math.min(totalPages, p + 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
            >
              Berikutnya
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
