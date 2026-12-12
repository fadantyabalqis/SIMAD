import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ModuleGroupKey, NavRoute, SecurityLogEntry, SimadCloudUser, UserAccessStatus, UserRole } from '../types/simad';
import {
  authFetch,
  clearInMemoryAuthSession,
  setInMemoryAuthSession,
} from '../utils/authSessionClient';
import { clearDeletedUserSessionArtifacts, DEMO_AUTH_STORAGE_KEY } from '../utils/cacheManager';

export const MODULE_DEFINITIONS: { key: ModuleGroupKey; label: string; description: string }[] = [
  { key: 'dashboard', label: 'Dashboard & Statistik', description: 'Ringkasan admin, statistik pembelian & penjualan' },
  { key: 'transaksi', label: 'Transaksi & Pesanan', description: 'Pesanan online desa, penjualan, pembelian, piutang & penerimaan' },
  { key: 'keuangan', label: 'Keuangan & Bank', description: 'Manajemen rekening bank, saldo kas & mutasi' },
  { key: 'master_data', label: 'Master Data & Peta', description: 'Produk, vendor, layanan, data desa, peta & tracking' },
  { key: 'maintenance', label: 'Maintenance & Jadwal', description: 'Checklist maintenance website desa & jadwal kunjungan' },
  { key: 'manajemen', label: 'Manajemen & Laporan', description: 'Promo banner, laporan terpadu, backup/restore & user' },
  { key: 'portal_pembeli', label: 'Portal Pembeli', description: 'Katalog, keranjang & pemesanan barang/layanan untuk akun desa' },
];

export const ALL_MODULE_KEYS: ModuleGroupKey[] = MODULE_DEFINITIONS.map((m) => m.key);
export const STAFF_MODULE_KEYS: ModuleGroupKey[] = MODULE_DEFINITIONS.filter(
  (m) => m.key !== 'portal_pembeli'
).map((m) => m.key);

export const ROLE_DEFAULT_MODULES: Record<UserRole, ModuleGroupKey[]> = {
  admin: STAFF_MODULE_KEYS,
  teknisi: ['master_data', 'maintenance'],
  akunting: ['dashboard', 'transaksi', 'keuangan', 'manajemen'],
  programmer: ['master_data', 'maintenance'],
  pembeli: ['portal_pembeli'],
};

const FIELD_OR_DEV_ALLOWED_MODULES: ModuleGroupKey[] = ['master_data', 'maintenance'];

function enforceRoleModuleScope(role: UserRole, modules: ModuleGroupKey[], isMainAdminFlag = false): ModuleGroupKey[] {
  if (isMainAdminFlag) return STAFF_MODULE_KEYS;
  if (role === 'pembeli') return ['portal_pembeli'];
  if (role === 'teknisi' || role === 'programmer') {
    const filtered = modules.filter((m) => FIELD_OR_DEV_ALLOWED_MODULES.includes(m));
    return filtered.length > 0 ? filtered : FIELD_OR_DEV_ALLOWED_MODULES;
  }
  return modules.filter((m) => m !== 'portal_pembeli');
}

export function getRouteModuleKey(route: NavRoute): ModuleGroupKey {
  if (route === 'dashboard' || route === 'pembelian-statistik' || route === 'transaksi-dashboard') {
    return 'dashboard';
  }
  if (
    route === 'katalog-pembeli' ||
    route === 'keranjang-pembeli' ||
    route === 'transfer-pembayaran' ||
    route === 'pesanan-saya' ||
    route === 'lacak-pengiriman'
  ) {
    return 'portal_pembeli';
  }
  if (
    route === 'pesanan-online' ||
    route === 'transaksi' ||
    route === 'pembelian' ||
    route === 'piutang' ||
    route === 'penerimaan'
  ) {
    return 'transaksi';
  }
  if (route === 'bank' || route === 'saldo-bank') {
    return 'keuangan';
  }
  if (route === 'website-maintenance' || route === 'jadwal' || route === 'pembayaran-riwayat') {
    return 'maintenance';
  }
  if (
    route === 'user' ||
    route === 'promo-banner' ||
    route === 'laporan' ||
    route === 'backup' ||
    route === 'profile'
  ) {
    return 'manajemen';
  }
  return 'master_data';
}

interface ServerSessionPayload {
  ok?: boolean;
  authenticated?: boolean;
  isPinUnlocked?: boolean;
  sessionId?: string | null;
  sessionToken?: string | null;
  defaultRoute?: NavRoute | null;
  user?: SimadCloudUser | null;
  users?: SimadCloudUser[];
  securityLogs?: SecurityLogEntry[];
  error?: string;
  deletedUid?: string;
  deletedUsername?: string;
}

interface AuthContextValue {
  currentProfile: SimadCloudUser | null;
  authError: string | null;
  deletedAccountNotice: string | null;
  isMainAdmin: boolean;
  isAdmin: boolean;
  isPinUnlocked: boolean;
  isSessionChecking: boolean;
  activeSessionId: string | null;
  registeredUsers: SimadCloudUser[];
  securityLogs: SecurityLogEntry[];
  verifyServerSession: (options?: { silent?: boolean }) => Promise<{
    authenticated: boolean;
    isPinUnlocked: boolean;
    defaultRoute: NavRoute | null;
  }>;
  loginWithCredentials: (username: string, password: string) => Promise<{
    ok: boolean;
    error?: string;
    sessionId?: string | null;
    defaultRoute?: NavRoute | null;
    isPinUnlocked?: boolean;
  }>;
  registerDemoAccount: (payload: {
    namaLengkap: string;
    username: string;
    email: string;
    noHp: string;
    password: string;
    role?: UserRole;
    desaId?: number;
    desaName?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    sessionId?: string | null;
    defaultRoute?: NavRoute | null;
  }>;
  logoutToLogin: () => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  lockSession: () => Promise<void>;
  setPersonalPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  disablePersonalPin: () => Promise<{ ok: boolean; error?: string }>;
  changeOwnPassword: (oldPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  updateOwnProfile: (
    namaLengkap: string,
    username: string,
    email: string,
    noHp: string
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteOwnProfile: (payload: { password: string; pin?: string }) => Promise<{ ok: boolean; error?: string }>;
  adminCreateUser: (payload: {
    namaLengkap: string;
    username: string;
    email: string;
    noHp: string;
    password: string;
    role: UserRole;
    status: UserAccessStatus;
    allowedModules: ModuleGroupKey[];
    desaId?: number;
    desaName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  adminUpdateUserAccess: (
    targetUid: string,
    payload: {
      role: UserRole;
      status: UserAccessStatus;
      allowedModules: ModuleGroupKey[];
      noHp?: string;
      desaId?: number | null;
      desaName?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  adminResetUserPassword: (targetUid: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  adminResetUserPin: (targetUid: string) => Promise<{ ok: boolean; error?: string }>;
  adminDeleteUser: (targetUid: string) => Promise<{ ok: boolean; error?: string }>;
  exportAuthSnapshot: () => { registeredUsers: SimadCloudUser[]; securityLogs: SecurityLogEntry[] };
  restoreAuthSnapshot: (snapshot: {
    registeredUsers?: SimadCloudUser[];
    securityLogs?: SecurityLogEntry[];
  }) => Promise<{ ok: boolean; error?: string }>;
  resetAuthAccounts: (logoutAfterReset?: boolean) => Promise<void>;
  canAccessRoute: (route: NavRoute) => boolean;
  getDefaultRoute: () => NavRoute;
  clearAuthError: () => void;
  clearDeletedAccountNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeSingleUser(u: SimadCloudUser): SimadCloudUser {
  return {
    ...u,
    passwordHash: '',
    pinHash: '',
    allowedModules: enforceRoleModuleScope(u.role, u.allowedModules ?? [], u.isMainAdmin),
  };
}

function sanitizeUserList(list?: SimadCloudUser[]): SimadCloudUser[] {
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeSingleUser);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentProfile, setCurrentProfile] = useState<SimadCloudUser | null>(null);
  const [registeredUsers, setRegisteredUsers] = useState<SimadCloudUser[]>([]);
  const [securityLogs, setSecurityLogs] = useState<SecurityLogEntry[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isPinUnlocked, setIsPinUnlocked] = useState(false);
  const [isSessionChecking, setIsSessionChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deletedAccountNotice, setDeletedAccountNotice] = useState<string | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const authSnapshotRef = useRef<{ authenticated: boolean; isPinUnlocked: boolean }>({
    authenticated: false,
    isPinUnlocked: false,
  });

  useEffect(() => {
    authSnapshotRef.current = {
      authenticated: Boolean(currentProfile),
      isPinUnlocked,
    };
  }, [currentProfile, isPinUnlocked]);

  const broadcastAuthChange = useCallback(() => {
    try {
      channelRef.current?.postMessage({ type: 'auth_changed', ts: Date.now() });
    } catch {
      // ignore BroadcastChannel failures
    }
  }, []);

  const applyServerState = useCallback((data: ServerSessionPayload) => {
    if (Array.isArray(data.users)) {
      setRegisteredUsers(sanitizeUserList(data.users));
    }
    if (Array.isArray(data.securityLogs)) {
      setSecurityLogs(data.securityLogs);
    }

    if (data.authenticated && data.user) {
      if (data.sessionToken || data.sessionId) {
        setInMemoryAuthSession(data.sessionToken ?? null, data.sessionId ?? null);
      }
      setActiveSessionId(data.sessionId ?? null);
      setCurrentProfile(sanitizeSingleUser(data.user));
      setIsPinUnlocked(Boolean(data.isPinUnlocked));
    } else if (data.authenticated === false) {
      clearInMemoryAuthSession();
      setActiveSessionId(null);
      setCurrentProfile(null);
      setIsPinUnlocked(false);
    }
  }, []);

  const verifyServerSession = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setIsSessionChecking(true);
      }
      try {
        const res = await authFetch('/api/auth/session', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        let data: ServerSessionPayload | null = null;
        try {
          data = (await res.json()) as ServerSessionPayload;
        } catch {
          data = null;
        }

        if (res.status === 401 || res.status === 403 || data?.authenticated === false) {
          clearInMemoryAuthSession();
          setActiveSessionId(null);
          setCurrentProfile(null);
          setIsPinUnlocked(false);
          if (data && Array.isArray(data.users)) {
            setRegisteredUsers(sanitizeUserList(data.users));
          }
          return { authenticated: false, isPinUnlocked: false, defaultRoute: null };
        }

        if (!res.ok || !data) {
          if (options?.silent && authSnapshotRef.current.authenticated) {
            return {
              authenticated: authSnapshotRef.current.authenticated,
              isPinUnlocked: authSnapshotRef.current.isPinUnlocked,
              defaultRoute: null,
            };
          }
          return { authenticated: false, isPinUnlocked: false, defaultRoute: null };
        }

        applyServerState(data);
        return {
          authenticated: Boolean(data.authenticated && data.user),
          isPinUnlocked: Boolean(data.isPinUnlocked),
          defaultRoute: data.defaultRoute ?? null,
        };
      } catch {
        const isOfflineOrSilent =
          options?.silent || (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (isOfflineOrSilent && authSnapshotRef.current.authenticated) {
          return {
            authenticated: authSnapshotRef.current.authenticated,
            isPinUnlocked: authSnapshotRef.current.isPinUnlocked,
            defaultRoute: null,
          };
        }
        clearInMemoryAuthSession();
        setActiveSessionId(null);
        setCurrentProfile(null);
        setIsPinUnlocked(false);
        return { authenticated: false, isPinUnlocked: false, defaultRoute: null };
      } finally {
        if (!options?.silent) {
          setIsSessionChecking(false);
        }
      }
    },
    [applyServerState]
  );

  // Strip any legacy activeUid/session state from localStorage and verify server session on mount
  useEffect(() => {
    try {
      localStorage.removeItem(DEMO_AUTH_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }

    void verifyServerSession();

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('simad_auth_channel');
        channelRef.current = bc;
        bc.onmessage = () => {
          void verifyServerSession({ silent: true });
        };
      } catch {
        channelRef.current = null;
      }
    }

    const handleRevalidate = () => {
      if (document.visibilityState === 'hidden') return;
      void verifyServerSession({ silent: true });
    };
    const handlePageShow = () => {
      void verifyServerSession({ silent: true });
    };

    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleRevalidate);
    document.addEventListener('visibilitychange', handleRevalidate);

    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleRevalidate);
      document.removeEventListener('visibilitychange', handleRevalidate);
      try {
        channelRef.current?.close();
      } catch {
        // ignore close failure
      }
      channelRef.current = null;
    };
  }, [verifyServerSession]);

  const isMainAdmin = Boolean(currentProfile?.isMainAdmin);
  const isAdmin = Boolean(
    currentProfile &&
      currentProfile.status === 'aktif' &&
      (currentProfile.isMainAdmin || currentProfile.role === 'admin')
  );

  const clearAuthError = () => setAuthError(null);

  const loginWithCredentials: AuthContextValue['loginWithCredentials'] = async (username, password) => {
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      const err = 'Username dan password wajib diisi.';
      setAuthError(err);
      return { ok: false, error: err };
    }

    try {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok || !data.user) {
        const err = data.error || 'Gagal login ke sistem.';
        setAuthError(err);
        return { ok: false, error: err };
      }

      setAuthError(null);
      setDeletedAccountNotice(null);
      applyServerState(data);
      broadcastAuthChange();
      return {
        ok: true,
        sessionId: data.sessionId ?? null,
        defaultRoute: data.defaultRoute ?? null,
        isPinUnlocked: Boolean(data.isPinUnlocked),
      };
    } catch {
      const err = 'Tidak dapat terhubung ke server autentikasi.';
      setAuthError(err);
      return { ok: false, error: err };
    }
  };

  const registerDemoAccount: AuthContextValue['registerDemoAccount'] = async (payload) => {
    try {
      const res = await authFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok || !data.user) {
        return { ok: false, error: data.error || 'Gagal mendaftar akun.' };
      }
      setAuthError(null);
      setDeletedAccountNotice(null);
      applyServerState(data);
      broadcastAuthChange();
      return {
        ok: true,
        sessionId: data.sessionId ?? null,
        defaultRoute: data.defaultRoute ?? null,
      };
    } catch {
      return { ok: false, error: 'Tidak dapat terhubung ke server pendaftaran.' };
    }
  };

  const logoutToLogin = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/logout', {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = (await res.json()) as ServerSessionPayload;
        if (Array.isArray(data.users)) {
          setRegisteredUsers(sanitizeUserList(data.users));
        }
      }
    } catch {
      // proceed clearing client session state even on network hiccup
    }

    try {
      sessionStorage.clear();
    } catch {
      // ignore storage errors
    }

    clearInMemoryAuthSession();
    setAuthError(null);
    setActiveSessionId(null);
    setCurrentProfile(null);
    setIsPinUnlocked(false);
    setSecurityLogs([]);

    try {
      window.history.replaceState({ simadGuest: true, view: 'login' }, '', '/login');
    } catch {
      // ignore history errors
    }
    broadcastAuthChange();
  }, [broadcastAuthChange]);

  const unlockWithPin = async (pin: string): Promise<boolean> => {
    if (!currentProfile) return false;
    try {
      const res = await authFetch('/api/auth/pin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        if (res.status === 401 && data.error?.toLowerCase().includes('sesi')) {
          void logoutToLogin();
        }
        return false;
      }
      setIsPinUnlocked(true);
      if (data.user) {
        setCurrentProfile(sanitizeSingleUser(data.user));
      }
      if (Array.isArray(data.users)) {
        setRegisteredUsers(sanitizeUserList(data.users));
      }
      if (Array.isArray(data.securityLogs)) {
        setSecurityLogs(data.securityLogs);
      }
      broadcastAuthChange();
      return true;
    } catch {
      return false;
    }
  };

  const lockSession = async () => {
    if (!currentProfile?.pinEnabled) return;
    try {
      await authFetch('/api/auth/pin/lock', { method: 'POST' });
    } catch {
      // still lock locally
    }
    setIsPinUnlocked(false);
    try {
      window.history.replaceState(
        { simadAuth: true, pinPending: true, sessionId: activeSessionId ?? undefined },
        '',
        '/verify-pin'
      );
    } catch {
      // ignore
    }
    broadcastAuthChange();
  };

  const setPersonalPin: AuthContextValue['setPersonalPin'] = async (pin) => {
    if (!currentProfile) return { ok: false, error: 'Tidak ada sesi aktif.' };
    try {
      const res = await authFetch('/api/auth/pin/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled: true, pin }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok || !data.user) {
        return { ok: false, error: data.error || 'Gagal menyimpan PIN keamanan.' };
      }
      setIsPinUnlocked(true);
      setCurrentProfile(sanitizeSingleUser(data.user));
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const disablePersonalPin: AuthContextValue['disablePersonalPin'] = async () => {
    if (!currentProfile) return { ok: false, error: 'Tidak ada sesi aktif.' };
    try {
      const res = await authFetch('/api/auth/pin/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ enabled: false }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok || !data.user) {
        return { ok: false, error: data.error || 'Gagal menonaktifkan PIN.' };
      }
      setIsPinUnlocked(true);
      setCurrentProfile(sanitizeSingleUser(data.user));
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const changeOwnPassword: AuthContextValue['changeOwnPassword'] = async (oldPassword, newPassword) => {
    if (!currentProfile) return { ok: false, error: 'Tidak ada sesi aktif.' };
    try {
      const res = await authFetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal mengganti password.' };
      }
      if (data.user) setCurrentProfile(sanitizeSingleUser(data.user));
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const updateOwnProfile: AuthContextValue['updateOwnProfile'] = async (
    namaLengkap,
    username,
    email,
    noHp
  ) => {
    if (!currentProfile) return { ok: false, error: 'Tidak ada sesi aktif.' };
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ namaLengkap, username, email, noHp }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal memperbarui profil.' };
      }
      if (data.user) setCurrentProfile(sanitizeSingleUser(data.user));
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const deleteOwnProfile: AuthContextValue['deleteOwnProfile'] = async ({ password, pin }) => {
    if (!currentProfile) {
      return { ok: false, error: 'Tidak ada sesi profil aktif.' };
    }
    const uid = currentProfile.uid;
    try {
      const res = await authFetch('/api/auth/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ password, pin }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal menghapus profil.' };
      }

      clearDeletedUserSessionArtifacts(uid);
      clearInMemoryAuthSession();
      setActiveSessionId(null);
      setCurrentProfile(null);
      setIsPinUnlocked(false);
      setAuthError(null);
      setSecurityLogs([]);
      if (Array.isArray(data.users)) {
        setRegisteredUsers(sanitizeUserList(data.users));
      }
      setDeletedAccountNotice(
        `Profil @${data.deletedUsername ?? currentProfile.username} berhasil dihapus secara permanen dan seluruh sesi login Anda telah diakhiri.`
      );
      try {
        window.history.replaceState({ simadGuest: true, view: 'login', simadSessionCleared: true }, '', '/login');
      } catch {
        // ignore history restrictions
      }
      broadcastAuthChange();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server untuk menghapus profil.' };
    }
  };

  const adminCreateUser: AuthContextValue['adminCreateUser'] = async (payload) => {
    if (!currentProfile || !isAdmin) return { ok: false, error: 'Hanya Admin yang dapat menambah akun.' };
    try {
      const res = await authFetch('/api/auth/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal menambah akun.' };
      }
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const adminUpdateUserAccess: AuthContextValue['adminUpdateUserAccess'] = async (targetUid, payload) => {
    if (!currentProfile || !isAdmin) {
      return { ok: false, error: 'Hanya Admin yang dapat memperbarui hak akses.' };
    }
    try {
      const res = await authFetch(`/api/auth/admin/users/${encodeURIComponent(targetUid)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal memperbarui hak akses pengguna.' };
      }
      if (data.user) {
        setCurrentProfile(sanitizeSingleUser(data.user));
      }
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const adminResetUserPassword: AuthContextValue['adminResetUserPassword'] = async (targetUid, newPassword) => {
    if (!currentProfile || !isAdmin) {
      return { ok: false, error: 'Hanya Admin yang dapat mereset password pengguna.' };
    }
    if (newPassword.length < 4) {
      return { ok: false, error: 'Password baru minimal 4 karakter.' };
    }
    try {
      const res = await authFetch(`/api/auth/admin/users/${encodeURIComponent(targetUid)}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ newPassword }),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal mereset password pengguna.' };
      }
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const adminResetUserPin: AuthContextValue['adminResetUserPin'] = async (targetUid) => {
    if (!currentProfile || !isAdmin) {
      return { ok: false, error: 'Hanya Admin yang dapat mereset PIN pengguna.' };
    }
    try {
      const res = await authFetch(`/api/auth/admin/users/${encodeURIComponent(targetUid)}/reset-pin`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal mereset PIN pengguna.' };
      }
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const adminDeleteUser: AuthContextValue['adminDeleteUser'] = async (targetUid) => {
    if (!currentProfile || !isAdmin) {
      return { ok: false, error: 'Hanya Admin yang dapat menghapus pengguna.' };
    }
    try {
      const res = await authFetch(`/api/auth/admin/users/${encodeURIComponent(targetUid)}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal menghapus akun pengguna.' };
      }
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const canAccessRoute = useCallback(
    (route: NavRoute): boolean => {
      if (!currentProfile || currentProfile.status !== 'aktif') return false;
      if (route === 'profile') return true;
      const group = getRouteModuleKey(route);
      if (group === 'portal_pembeli') {
        return currentProfile.role === 'pembeli' && currentProfile.allowedModules.includes('portal_pembeli');
      }
      if (currentProfile.role === 'pembeli') return false;
      if (route === 'user' || route === 'backup') return isAdmin;
      if (isMainAdmin || currentProfile.role === 'admin') return true;
      if (route === 'promo-banner') return false;

      const techBlockedMasterRoutes: NavRoute[] = [
        'produk',
        'kategori',
        'stock-opname',
        'vendor',
        'layanan',
        'biaya',
        'website-desa',
        'tracking-desa',
      ];
      if (currentProfile.role === 'teknisi') {
        if (group !== 'master_data' && group !== 'maintenance') return false;
        if (route === 'website-maintenance') return false;
        if (techBlockedMasterRoutes.includes(route)) return false;
      }

      const progBlockedMasterRoutes: NavRoute[] = [
        'produk',
        'kategori',
        'stock-opname',
        'vendor',
        'layanan',
        'biaya',
      ];
      if (currentProfile.role === 'programmer') {
        if (group !== 'master_data' && group !== 'maintenance') return false;
        if (route === 'jadwal') return false;
        if (progBlockedMasterRoutes.includes(route)) return false;
      }

      if (route === 'pembayaran-riwayat' && currentProfile.role === 'akunting') {
        return true;
      }

      return currentProfile.allowedModules.includes(group);
    },
    [currentProfile, isAdmin, isMainAdmin]
  );

  const getDefaultRoute = useCallback((): NavRoute => {
    const candidates: NavRoute[] = ['dashboard', 'website-maintenance', 'jadwal', 'katalog-pembeli', 'profile'];
    for (const candidate of candidates) {
      if (canAccessRoute(candidate)) return candidate;
    }
    return 'profile';
  }, [canAccessRoute]);

  const exportAuthSnapshot: AuthContextValue['exportAuthSnapshot'] = () => ({
    registeredUsers,
    securityLogs,
  });

  const restoreAuthSnapshot: AuthContextValue['restoreAuthSnapshot'] = async (snapshot) => {
    if (!Array.isArray(snapshot.registeredUsers) || snapshot.registeredUsers.length === 0) {
      return { ok: false, error: 'Snapshot akun kosong atau tidak valid.' };
    }
    if (!currentProfile || !isAdmin) {
      return { ok: false, error: 'Hanya Admin yang dapat memulihkan snapshot akun.' };
    }
    try {
      const res = await authFetch('/api/auth/admin/restore-snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(snapshot),
      });
      const data = (await res.json()) as ServerSessionPayload;
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Gagal memulihkan snapshot akun pengguna.' };
      }
      if (Array.isArray(data.users)) setRegisteredUsers(sanitizeUserList(data.users));
      if (Array.isArray(data.securityLogs)) setSecurityLogs(data.securityLogs);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server untuk memulihkan snapshot akun.' };
    }
  };

  const resetAuthAccounts = async (logoutAfterReset = false) => {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith('simad_demo_pin_ok_')) {
          sessionStorage.removeItem(key);
        }
      }
    } catch {
      // ignore
    }

    if (currentProfile && isAdmin) {
      try {
        const res = await authFetch('/api/auth/admin/reset-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ logoutAfterReset }),
        });
        const data = (await res.json()) as ServerSessionPayload;
        if (res.ok && data.ok) {
          applyServerState(data);
          if (logoutAfterReset) {
            try {
              window.history.replaceState({ simadGuest: true, view: 'login' }, '', '/login');
            } catch {
              // ignore
            }
          }
          broadcastAuthChange();
          return;
        }
      } catch {
        // fallback below
      }
    }

    await verifyServerSession({ silent: true });
    if (logoutAfterReset) {
      await logoutToLogin();
    }
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      currentProfile,
      authError,
      deletedAccountNotice,
      isMainAdmin,
      isAdmin,
      isPinUnlocked,
      isSessionChecking,
      activeSessionId,
      registeredUsers,
      securityLogs,
      verifyServerSession,
      loginWithCredentials,
      registerDemoAccount,
      logoutToLogin,
      unlockWithPin,
      lockSession,
      setPersonalPin,
      disablePersonalPin,
      changeOwnPassword,
      updateOwnProfile,
      deleteOwnProfile,
      adminCreateUser,
      adminUpdateUserAccess,
      adminResetUserPassword,
      adminResetUserPin,
      adminDeleteUser,
      exportAuthSnapshot,
      restoreAuthSnapshot,
      resetAuthAccounts,
      canAccessRoute,
      getDefaultRoute,
      clearAuthError,
      clearDeletedAccountNotice: () => setDeletedAccountNotice(null),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      currentProfile,
      authError,
      deletedAccountNotice,
      isMainAdmin,
      isAdmin,
      isPinUnlocked,
      isSessionChecking,
      activeSessionId,
      registeredUsers,
      securityLogs,
      verifyServerSession,
      logoutToLogin,
      canAccessRoute,
      getDefaultRoute,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
