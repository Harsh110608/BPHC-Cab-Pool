export function BotanicalMarginSprigs() {
  const base = import.meta.env.BASE_URL;

  return (
    <>
      {/* Left Eucalyptus Sprig — Light Mode & Dark Mode pairs extracted from your artwork */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-14 z-0 hidden lg:block select-none"
      >
        <img
          src={`${base}botanical/light-left.png`}
          alt=""
          className="block dark:hidden w-32 xl:w-44 h-auto opacity-85 animate-leaf-sway origin-top-left"
        />
        <img
          src={`${base}botanical/dark-left.png`}
          alt=""
          className="hidden dark:block w-32 xl:w-44 h-auto opacity-90 animate-leaf-sway origin-top-left"
        />
      </div>

      {/* Right Olive Sprig — Light Mode & Dark Mode pairs extracted from your artwork */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed right-0 top-16 z-0 hidden lg:block select-none"
      >
        <img
          src={`${base}botanical/light-right.png`}
          alt=""
          className="block dark:hidden w-32 xl:w-40 h-auto opacity-85 animate-leaf-sway origin-top-right"
        />
        <img
          src={`${base}botanical/dark-right.png`}
          alt=""
          className="hidden dark:block w-32 xl:w-40 h-auto opacity-90 animate-leaf-sway origin-top-right"
        />
      </div>
    </>
  );
}
