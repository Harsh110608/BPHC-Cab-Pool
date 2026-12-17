import { useEffect, useRef } from 'react';
import { Clock, Lock, MessageSquareLock, ShieldCheck, X } from 'lucide-react';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PrivacyModal({ isOpen, onClose }: PrivacyModalProps) {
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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="privacy-modal-title"
      onClose={handleClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-slate-200/90 bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 p-6 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="privacy-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              How Your Privacy Works
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Zero-phone-number BPHC cab pooling</p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          aria-label="Close privacy dialog"
          onClick={handleClose}
          className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <ul className="mt-5 space-y-3.5 text-sm text-slate-700 dark:text-slate-300">
        <li className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
          <Lock className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Zero Stored Phone Numbers</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              We never ask for or store your phone number when you sign up or post a ride.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
          <MessageSquareLock className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Approval-Only Private Chat</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              Nobody can message you until you manually review their verified BITS ID and click Accept.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
          <Clock className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Auto-Deleting Chats</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              All ride requests and private chat messages are permanently wiped automatically 2 hours after the ride departs.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">BPHC-Only &amp; Anti-Spam</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              Restricted strictly to @hyderabad.bits-pilani.ac.in accounts with a 5-requests/day limit and one-click ride reporting.
            </p>
          </div>
        </li>
      </ul>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={handleClose}
          className="min-h-11 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
        >
          Got it
        </button>
      </div>
    </dialog>
  );
}
