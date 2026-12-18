import { useEffect, useRef } from 'react';
import { Bell, Download, Loader2, Moon, Settings, Sun, X } from 'lucide-react';
import { usePushAlerts } from '../context/PushAlertsContext';
import { usePwaInstall } from '../context/PwaInstallContext';
import { useTheme } from '../context/ThemeContext';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { status, isIos, isStandalone, busy, handleAlertAction, enableAlertsDirectly } = usePushAlerts();
  const { canInstall, isInstalled, triggerInstall } = usePwaInstall();
  const { isDark, toggleTheme } = useTheme();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [isOpen]);

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  }

  const pushEnabled = status === 'enabled';
  const needsIosInstall = isIos && !isStandalone;

  const statusText = pushEnabled
    ? 'Active on this device'
    : status === 'blocked'
      ? 'Blocked in browser settings'
      : needsIosInstall
        ? 'Install app first on iPhone'
        : status === 'unsupported'
          ? 'Not supported on this browser'
          : 'Off';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-modal-title"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[#475F4E]/15 bg-[#F8F7F4] p-6 text-[#2D3430] shadow-2xl dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="settings-modal-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              Settings
            </h1>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              Alerts, appearance &amp; app install
            </p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          aria-label="Close settings"
          onClick={handleClose}
          className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-5 space-y-3">
        {/* Push Notifications Switch Row */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#475F4E]/12 bg-[#F1F5F2] p-4 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629]">
          <div className="flex items-start gap-3 min-w-0">
            <Bell className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                Push Notifications
              </p>
              <p
                className={`text-xs mt-0.5 ${
                  pushEnabled
                    ? 'font-medium text-[#3A5442] dark:text-[#88B899]'
                    : status === 'blocked'
                      ? 'font-medium text-[#B8544E] dark:text-[#E08983]'
                      : 'text-[#5E6B63] dark:text-[#A5B3AA]'
                }`}
              >
                {statusText}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={pushEnabled}
            aria-label="Toggle push notifications"
            disabled={busy || status === 'unsupported'}
            onClick={() => {
              if (status !== 'enabled' && needsIosInstall) {
                handleClose();
                void enableAlertsDirectly();
                return;
              }
              void handleAlertAction();
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
              pushEnabled
                ? 'border-[#46604E] bg-[#46604E] dark:border-[#4C8261] dark:bg-[#4C8261]'
                : 'border-[#475F4E]/25 bg-[#D8E2DB] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926]'
            }`}
          >
            {busy ? (
              <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin text-white" aria-hidden="true" />
            ) : (
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-[#F8F7F4] shadow-xs transition-transform duration-200 ${
                  pushEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            )}
          </button>
        </div>

        {/* Appearance Quick Toggle */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#475F4E]/12 bg-[#F1F5F2] p-4 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629]">
          <div className="flex items-start gap-3">
            {isDark ? (
              <Moon className="h-5 w-5 shrink-0 text-[#88B899] mt-0.5" aria-hidden="true" />
            ) : (
              <Sun className="h-5 w-5 shrink-0 text-[#46604E] mt-0.5" aria-hidden="true" />
            )}
            <div>
              <p className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                Appearance
              </p>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5">
                {isDark ? 'Smoked Charcoal (Dark)' : 'Sage Mist (Light)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="botanical-btn min-h-10 rounded-xl border border-[#475F4E]/18 bg-[#F8F7F4] px-3.5 py-1.5 text-xs font-semibold text-[#2D3430] hover:bg-[#E1ECE4]/70 dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
          >
            {isDark ? 'Use Light' : 'Use Dark'}
          </button>
        </div>

        {/* Install App Row (hidden when already in standalone PWA mode) */}
        {canInstall && !isInstalled && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#475F4E]/12 bg-[#F1F5F2] p-4 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629]">
            <div className="flex items-start gap-3">
              <Download className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                  Install App
                </p>
                <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5">
                  Add BPHC Cabs to your home screen
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                handleClose();
                void triggerInstall();
              }}
              className="botanical-btn min-h-10 rounded-xl bg-[#46604E] px-3.5 py-1.5 text-xs font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
            >
              Install
            </button>
          </div>
        )}
      </div>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={handleClose}
          className="botanical-btn min-h-11 rounded-2xl bg-[#46604E] px-5 py-2 text-sm font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
        >
          Done
        </button>
      </div>
    </dialog>
  );
}
