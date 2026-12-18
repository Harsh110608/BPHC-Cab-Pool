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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-6 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#46604E] to-[#6D8B74] dark:from-[#4C8261] dark:to-[#6BA380] text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="privacy-modal-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              How Your Privacy Works
            </h1>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">Zero-phone-number BPHC cab pooling</p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          aria-label="Close privacy dialog"
          onClick={handleClose}
          className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <ul className="mt-5 space-y-3 text-sm text-[#333A42] dark:text-[#D5DFD8]">
        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] p-3.5">
          <Lock className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#EEF3EF]">Zero Stored Phone Numbers</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5 leading-relaxed">
              We never ask for or store your phone number when you sign up or post a ride.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] p-3.5">
          <MessageSquareLock className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#EEF3EF]">Approval-Only Private Chat</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5 leading-relaxed">
              Nobody can message you until you manually review their verified BITS ID and click Accept.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] p-3.5">
          <Clock className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#EEF3EF]">Auto-Deleting Chats</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5 leading-relaxed">
              Rides expire after their target time + time window, and all rides, requests, and private chat messages are permanently wiped 2 hours after expiry.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] p-3.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#EEF3EF]">BPHC-Only &amp; Anti-Spam</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5 leading-relaxed">
              Restricted strictly to @hyderabad.bits-pilani.ac.in accounts with a 5-requests/day limit and one-click ride reporting.
            </p>
          </div>
        </li>
      </ul>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={handleClose}
          className="botanical-btn min-h-11 rounded-xl bg-[#46604E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
        >
          Got it
        </button>
      </div>
    </dialog>
  );
}
