export function TinyLeafIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M15.2 2.8C9.6 2.9 4.9 5.9 3.6 11.7C3.4 12.9 3.1 14.1 2.8 14.9C3.6 14.6 4.8 14.3 6 14.1C11.8 12.8 15.1 8.4 15.2 2.8Z"
        fill="#6D8B74"
        fillOpacity="0.32"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.3 14.4C6.4 11.4 9.5 8.5 12.1 5.9"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BotanicalMarginSprigs() {
  return (
    <>
      {/* Top-Left Watercolor-Style Eucalyptus Sprig (lg+ desktop only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-4 top-10 z-0 hidden lg:block opacity-60 dark:opacity-25 select-none"
      >
        <svg
          width="190"
          height="240"
          viewBox="0 0 190 240"
          fill="none"
          className="animate-leaf-sway origin-top-left"
        >
          {/* Main curved stem */}
          <path
            d="M-6 -4C26 32 54 68 78 112C94 142 104 176 110 206"
            stroke="#607C67"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />
          {/* Branchlet */}
          <path
            d="M44 54C56 46 72 38 92 32"
            stroke="#607C67"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeOpacity="0.55"
          />
          <path
            d="M66 90C46 94 30 100 18 110"
            stroke="#607C67"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeOpacity="0.55"
          />

          {/* Eucalyptus / Olive leaves */}
          <ellipse cx="38" cy="24" rx="22" ry="11" transform="rotate(-18 38 24)" fill="#7A9A82" fillOpacity="0.45" stroke="#4D6A54" strokeOpacity="0.35" />
          <ellipse cx="94" cy="30" rx="23" ry="11.5" transform="rotate(-14 94 30)" fill="#6B8C73" fillOpacity="0.52" stroke="#4D6A54" strokeOpacity="0.38" />
          <ellipse cx="14" cy="64" rx="20" ry="10.5" transform="rotate(24 14 64)" fill="#89A890" fillOpacity="0.4" stroke="#4D6A54" strokeOpacity="0.32" />
          <ellipse cx="76" cy="70" rx="21" ry="11" transform="rotate(-28 76 70)" fill="#75967D" fillOpacity="0.48" stroke="#4D6A54" strokeOpacity="0.36" />
          <ellipse cx="20" cy="112" rx="22" ry="11" transform="rotate(14 20 112)" fill="#6E8E76" fillOpacity="0.46" stroke="#4D6A54" strokeOpacity="0.35" />
          <ellipse cx="102" cy="114" rx="20" ry="10.5" transform="rotate(-22 102 114)" fill="#83A38B" fillOpacity="0.42" stroke="#4D6A54" strokeOpacity="0.32" />
          <ellipse cx="64" cy="148" rx="19" ry="10" transform="rotate(22 64 148)" fill="#76967E" fillOpacity="0.44" stroke="#4D6A54" strokeOpacity="0.32" />
          <ellipse cx="116" cy="166" rx="18" ry="9.5" transform="rotate(-28 116 166)" fill="#678870" fillOpacity="0.45" stroke="#4D6A54" strokeOpacity="0.34" />
          <ellipse cx="86" cy="196" rx="17" ry="9" transform="rotate(16 86 196)" fill="#88A78F" fillOpacity="0.38" stroke="#4D6A54" strokeOpacity="0.28" />
        </svg>
      </div>

      {/* Top-Right Watercolor-Style Olive Sprig (lg+ desktop only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-3 top-14 z-0 hidden lg:block opacity-60 dark:opacity-25 select-none"
      >
        <svg
          width="195"
          height="220"
          viewBox="0 0 195 220"
          fill="none"
          className="animate-leaf-sway origin-top-right"
        >
          <path
            d="M198 18C164 44 134 74 106 112C88 136 74 162 64 188"
            stroke="#607C67"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeOpacity="0.68"
          />
          <path
            d="M150 56C136 42 118 32 96 24"
            stroke="#607C67"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeOpacity="0.52"
          />
          <path
            d="M126 88C144 92 162 98 178 106"
            stroke="#607C67"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeOpacity="0.52"
          />

          <path d="M168 38C152 24 128 22 116 32C128 44 152 48 168 38Z" fill="#76967E" fillOpacity="0.48" stroke="#4D6A54" strokeOpacity="0.35" />
          <path d="M100 26C84 18 64 20 56 32C70 42 90 40 100 26Z" fill="#89A890" fillOpacity="0.42" stroke="#4D6A54" strokeOpacity="0.32" />
          <path d="M142 66C124 54 102 56 90 68C104 80 128 78 142 66Z" fill="#688870" fillOpacity="0.5" stroke="#4D6A54" strokeOpacity="0.36" />
          <path d="M178 106C164 90 142 86 128 96C140 110 164 114 178 106Z" fill="#7A9A82" fillOpacity="0.46" stroke="#4D6A54" strokeOpacity="0.34" />
          <path d="M114 104C94 94 72 98 62 112C76 124 100 120 114 104Z" fill="#719279" fillOpacity="0.48" stroke="#4D6A54" strokeOpacity="0.34" />
          <path d="M138 140C122 128 100 128 88 138C100 150 124 152 138 140Z" fill="#88A78F" fillOpacity="0.42" stroke="#4D6A54" strokeOpacity="0.3" />
          <path d="M84 146C66 138 46 144 38 158C52 168 74 162 84 146Z" fill="#6B8C73" fillOpacity="0.45" stroke="#4D6A54" strokeOpacity="0.32" />
          <path d="M76 184C60 176 42 182 36 196C50 204 68 198 76 184Z" fill="#7E9F86" fillOpacity="0.4" stroke="#4D6A54" strokeOpacity="0.28" />
        </svg>
      </div>
    </>
  );
}
