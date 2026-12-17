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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-white/15 bg-slate-900/90 backdrop-blur-2xl p-6 text-slate-100 shadow-[0_25px_70px_rgba(0,0,0,0.65)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4285F4] via-[#24C1E0] to-[#7C4DFF] text-white shadow-lg shadow-cyan-500/20">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="privacy-modal-title" className="text-lg font-bold text-white">
              How Your Privacy Works
            </h1>
            <p className="text-xs text-slate-400">Zero-phone-number BPHC cab pooling</p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          aria-label="Close privacy dialog"
          onClick={handleClose}
          className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <ul className="mt-5 space-y-3 text-sm text-slate-300">
        <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
          <Lock className="h-5 w-5 shrink-0 text-cyan-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-white">Zero Stored Phone Numbers</p>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              We never ask for or store your phone number when you sign up or post a ride.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
          <MessageSquareLock className="h-5 w-5 shrink-0 text-cyan-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-white">Approval-Only Private Chat</p>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Nobody can message you until you manually review their verified BITS ID and click Accept.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
          <Clock className="h-5 w-5 shrink-0 text-cyan-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-white">Auto-Deleting Chats</p>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              All ride requests and private chat messages are permanently wiped automatically 2 hours after the ride departs.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-cyan-400 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-white">BPHC-Only &amp; Anti-Spam</p>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Restricted strictly to @hyderabad.bits-pilani.ac.in accounts with a 5-requests/day limit and one-click ride reporting.
            </p>
          </div>
        </li>
      </ul>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={handleClose}
          className="min-h-11 rounded-xl bg-gradient-to-r from-[#4285F4] to-[#24C1E0] px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:brightness-110 cursor-pointer"
        >
          Got it
        </button>
      </div>
    </dialog>
  );
}
