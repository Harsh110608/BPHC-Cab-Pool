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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[#2B3D34] dark:bg-[#151F1B] dark:text-[#E8EFEA] p-6 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#46604E] to-[#6D8B74] dark:from-[#4E745B] dark:to-[#7EA88B] text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="privacy-modal-title" className="text-lg font-bold text-[#2D3430] dark:text-[#E8EFEA]">
              How Your Privacy Works
            </h1>
            <p className="text-xs text-[#5E6B63] dark:text-[#9EB0A4]">Zero-phone-number BPHC cab pooling</p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          aria-label="Close privacy dialog"
          onClick={handleClose}
          className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#9EB0A4] dark:hover:bg-[#1E2E26] dark:hover:text-[#E8EFEA] cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <ul className="mt-5 space-y-3 text-sm text-[#333A42] dark:text-[#C8D6CD]">
        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[#25362E] dark:bg-[#1A2620] p-3.5">
          <Lock className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#7EA88B] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA]">Zero Stored Phone Numbers</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#9EB0A4] mt-0.5 leading-relaxed">
              We never ask for or store your phone number when you sign up or post a ride.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[#25362E] dark:bg-[#1A2620] p-3.5">
          <MessageSquareLock className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#7EA88B] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA]">Approval-Only Private Chat</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#9EB0A4] mt-0.5 leading-relaxed">
              Nobody can message you until you manually review their verified BITS ID and click Accept.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[#25362E] dark:bg-[#1A2620] p-3.5">
          <Clock className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#7EA88B] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA]">Auto-Deleting Chats</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#9EB0A4] mt-0.5 leading-relaxed">
              All ride requests and private chat messages are permanently wiped automatically 2 hours after the ride departs.
            </p>
          </div>
        </li>

        <li className="flex items-start gap-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2] dark:border-[#25362E] dark:bg-[#1A2620] p-3.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#7EA88B] mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA]">BPHC-Only &amp; Anti-Spam</p>
            <p className="text-xs text-[#5E6B63] dark:text-[#9EB0A4] mt-0.5 leading-relaxed">
              Restricted strictly to @hyderabad.bits-pilani.ac.in accounts with a 5-requests/day limit and one-click ride reporting.
            </p>
          </div>
        </li>
      </ul>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={handleClose}
          className="min-h-11 rounded-xl bg-[#46604E] px-5 py-2 text-sm font-semibold text-white transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4E745B] dark:hover:bg-[#5E886D] cursor-pointer"
        >
          Got it
        </button>
      </div>
    </dialog>
  );
}
