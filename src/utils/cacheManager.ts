export const SIMAD_CACHE_EPOCH = 'v2_clean_20261210';
export const SIMAD_CACHE_EPOCH_KEY = 'simad_cache_epoch';

export const SIMAD_STATE_STORAGE_KEY = 'simad_desaonline_state_v2';
export const PORTAL_ORDERS_STORAGE_KEY = 'simad_portal_orders_v2';
export const BUYER_CARTS_STORAGE_KEY = 'simad_buyer_carts_v2';
export const DEMO_AUTH_STORAGE_KEY = 'simad_demo_auth_state_v2';

const LEGACY_KEYS = [
  'simad_desaonline_state_v1',
  'simad_portal_orders_v1',
  'simad_buyer_carts_v1',
  'simad_demo_auth_state_v1',
];

function clearPrefixedStorage(storage: Storage, prefix: string): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(prefix)) {
        keys.push(key);
      }
    }
    keys.forEach((k) => storage.removeItem(k));
  } catch {
    // ignore storage access issues
  }
}

export function purgeAllBrowserCaches(): void {
  try {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    clearPrefixedStorage(localStorage, 'simad_');
    clearPrefixedStorage(sessionStorage, 'simad_');
    localStorage.setItem(SIMAD_CACHE_EPOCH_KEY, SIMAD_CACHE_EPOCH);
  } catch {
    // ignore storage errors
  }

  try {
    if (typeof window !== 'undefined' && 'caches' in window && window.caches) {
      void window.caches
        .keys()
        .then((names) => Promise.all(names.map((name) => window.caches.delete(name))))
        .catch(() => undefined);
    }
  } catch {
    // ignore CacheStorage errors
  }
}

export function expireAllAccessibleCookies(): void {
  if (typeof document === 'undefined' || !document.cookie) return;
  try {
    const cookies = document.cookie.split(';');
    for (const raw of cookies) {
      const eqIdx = raw.indexOf('=');
      const name = (eqIdx > -1 ? raw.slice(0, eqIdx) : raw).trim();
      if (!name) continue;
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=None; Secure`;
    }
  } catch {
    // ignore cookie restrictions
  }
}

export function clearDeletedUserSessionArtifacts(uid: string): void {
  // 1. Clear sessionStorage completely (PIN unlocks, temporary session flags, tokens)
  try {
    sessionStorage.clear();
  } catch {
    // ignore storage errors
  }

  // 2. Remove deleted user's local activity tracking, buyer cart, and any loose session/token keys
  try {
    localStorage.removeItem(`simad_seen_activity_v2_${uid}`);
    const rawCarts = localStorage.getItem(BUYER_CARTS_STORAGE_KEY);
    if (rawCarts) {
      const parsedCarts = JSON.parse(rawCarts) as Record<string, unknown>;
      if (parsedCarts && typeof parsedCarts === 'object' && uid in parsedCarts) {
        delete parsedCarts[uid];
        localStorage.setItem(BUYER_CARTS_STORAGE_KEY, JSON.stringify(parsedCarts));
      }
    }
    const tokenKeyPattern = /(^|_|-)(token|auth_token|access_token|refresh_token|session|session_id|jwt|active_user)(_|-|$)/i;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key !== DEMO_AUTH_STORAGE_KEY && (key.includes(uid) || tokenKeyPattern.test(key))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }

  // 3. Expire all browser cookies accessible to the document
  expireAllAccessibleCookies();

  // 4. Purge CacheStorage entries so no cached responses from the deleted profile session remain
  try {
    if (typeof window !== 'undefined' && 'caches' in window && window.caches) {
      void window.caches
        .keys()
        .then((names) => Promise.all(names.map((name) => window.caches.delete(name))))
        .catch(() => undefined);
    }
  } catch {
    // ignore CacheStorage errors
  }
}

export function runOneTimeCachePurgeIfNeeded(): void {
  try {
    const currentEpoch = localStorage.getItem(SIMAD_CACHE_EPOCH_KEY);
    if (currentEpoch !== SIMAD_CACHE_EPOCH) {
      purgeAllBrowserCaches();
    }
  } catch {
    // ignore storage errors
  }
}
