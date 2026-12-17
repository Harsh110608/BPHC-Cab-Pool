import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PlusSquare, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallContextValue {
  canInstall: boolean;
  isInstalled: boolean;
  triggerInstall: () => Promise<void>;
}

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const safariStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaStandalone || safariStandalone;
}

function checkIos(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isAppleTouchDevice = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isAppleTouchDevice || isIpadOs;
}

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkStandalone());
  const [isIos] = useState<boolean>(() => checkIos());
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');

    function handleDisplayModeChange() {
      setIsInstalled(checkStandalone());
    }

    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setIosGuideOpen(false);
    }

    standaloneQuery.addEventListener('change', handleDisplayModeChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      standaloneQuery.removeEventListener('change', handleDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (iosGuideOpen && !dialog.open) {
      dialog.showModal();
    } else if (!iosGuideOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [iosGuideOpen]);

  const closeIosGuide = useCallback(() => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    setIosGuideOpen(false);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isInstalled) return;

    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }

    if (isIos) {
      setIosGuideOpen(true);
    }
  }, [deferredPrompt, isInstalled, isIos]);

  const canInstall = !isInstalled && (deferredPrompt !== null || isIos);

  return (
    <PwaInstallContext.Provider value={{ canInstall, isInstalled, triggerInstall }}>
      {children}

      {/* iOS Safari 2-Step Install Guide Modal */}
      <dialog
        ref={dialogRef}
        aria-labelledby="ios-install-title"
        onClose={closeIosGuide}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-xs">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="ios-install-title" className="text-base font-bold text-slate-900 dark:text-white">
                Install BPHC Cabs
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add to your iPhone / iPad Home Screen
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close install guide"
            onClick={closeIosGuide}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ol className="mt-4 space-y-3 text-xs text-slate-700 dark:text-slate-300">
          <li className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
            <Share className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="text-slate-900 dark:text-white">Step 1:</strong> Tap the{' '}
              <strong className="text-slate-900 dark:text-white">Share</strong> icon at the bottom of Safari.
            </span>
          </li>
          <li className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
            <PlusSquare className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="text-slate-900 dark:text-white">Step 2:</strong> Scroll down and tap{' '}
              <strong className="text-slate-900 dark:text-white">&apos;Add to Home Screen&apos;</strong>.
            </span>
          </li>
        </ol>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={closeIosGuide}
            className="min-h-11 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </dialog>
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall(): PwaInstallContextValue {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error('usePwaInstall must be used inside PwaInstallProvider.');
  }
  return ctx;
}
