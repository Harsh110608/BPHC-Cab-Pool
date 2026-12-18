import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Bell, PlusSquare, Share, Smartphone, X } from 'lucide-react';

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

      {/* iOS Safari 3-Step Install Guide Modal */}
      <dialog
        ref={dialogRef}
        aria-labelledby="ios-install-title"
        onClose={closeIosGuide}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeIosGuide();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-[#475F4E]/15 bg-[#F8F7F4] p-6 text-[#2D3430] shadow-2xl dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="ios-install-title" className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                Install BPHC Cab Pool
              </h1>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                3 quick steps on iPhone / iPad Safari
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close install guide"
            onClick={closeIosGuide}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ol className="mt-4 space-y-2.5 text-xs text-[#2D3430] dark:text-[#EEF3EF]">
          <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
            <Share className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
            <span>
              <strong>Step 1:</strong> Tap the <strong>Share</strong> button (square with upward arrow) at the bottom of Safari.
            </span>
          </li>
          <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
            <PlusSquare className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
            <span>
              <strong>Step 2:</strong> Scroll down and tap <strong>Add to Home Screen</strong> (then tap Add).
            </span>
          </li>
          <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
            <Bell className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
            <span>
              <strong>Step 3:</strong> Open <strong>BPHC Cabs</strong> from your Home Screen and tap <strong>Turn On Instant Alerts</strong>.
            </span>
          </li>
        </ol>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={closeIosGuide}
            className="botanical-btn min-h-11 rounded-2xl bg-[#46604E] px-5 py-2 text-xs font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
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
