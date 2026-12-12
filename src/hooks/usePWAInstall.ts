import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DevicePlatform = 'desktop' | 'android' | 'ios';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectPlatform(): DevicePlatform {
  if (typeof window === 'undefined') return 'desktop';
  const ua = window.navigator.userAgent.toLowerCase();
  const isIPadOS =
    /macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/.test(ua) || isIPadOS) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

function detectBrowserLabel(): string {
  if (typeof window === 'undefined') return 'Browser';
  const ua = window.navigator.userAgent;
  if (/Edg\//i.test(ua)) return 'Microsoft Edge';
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
  if (/Firefox\//i.test(ua) || /FxiOS/i.test(ua)) return 'Firefox';
  if (/Chrome\//i.test(ua) || /CriOS/i.test(ua)) return 'Google Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Browser';
}

// Keep reference across component remounts (e.g. LoginView -> AppShell transition)
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

function notifyPromptListeners() {
  promptListeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });
  window.addEventListener('appinstalled', () => {
    cachedDeferredPrompt = null;
    notifyPromptListeners();
  });
}

export function usePWAInstall() {
  const [hasPrompt, setHasPrompt] = useState<boolean>(() => Boolean(cachedDeferredPrompt));
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [platform, setPlatform] = useState<DevicePlatform>(() => detectPlatform());
  const [browserLabel, setBrowserLabel] = useState<string>(() => detectBrowserLabel());
  const [isEmbedded, setIsEmbedded] = useState<boolean>(false);

  useEffect(() => {
    setIsInstalled(detectStandalone());
    setPlatform(detectPlatform());
    setBrowserLabel(detectBrowserLabel());
    try {
      setIsEmbedded(window.self !== window.top);
    } catch {
      setIsEmbedded(true);
    }

    const syncPrompt = () => {
      setHasPrompt(Boolean(cachedDeferredPrompt));
      if (detectStandalone()) setIsInstalled(true);
    };
    promptListeners.add(syncPrompt);

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        setIsInstalled(true);
        cachedDeferredPrompt = null;
        setHasPrompt(false);
      } else {
        setIsInstalled(detectStandalone());
      }
    };
    mediaQuery.addEventListener('change', onDisplayChange);

    const onInstalled = () => {
      setIsInstalled(true);
      cachedDeferredPrompt = null;
      setHasPrompt(false);
    };
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      promptListeners.delete(syncPrompt);
      mediaQuery.removeEventListener('change', onDisplayChange);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!cachedDeferredPrompt) return 'unavailable';
    try {
      await cachedDeferredPrompt.prompt();
      const { outcome } = await cachedDeferredPrompt.userChoice;
      cachedDeferredPrompt = null;
      notifyPromptListeners();
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, []);

  return {
    isInstallable: hasPrompt,
    isInstalled,
    platform,
    isIOS: platform === 'ios',
    isAndroid: platform === 'android',
    browserLabel,
    isEmbedded,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
