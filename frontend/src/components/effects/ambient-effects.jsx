export default function AmbientEffects() {
  return (
    <>
      <div className="effects-grid" />
      <div className="effects-noise" />
      <div className="effects-vignette" />
      <div className="pointer-events-none fixed inset-0 z-[13] overflow-hidden">
        <span className="floating-orb left-[8%] top-[18%] h-32 w-32 bg-blue-500/25 blur-[40px]" />
        <span className="floating-orb right-[14%] top-[24%] h-28 w-28 bg-cyan-400/20 blur-[36px]" />
        <span className="floating-orb bottom-[16%] left-[22%] h-24 w-24 bg-blue-300/18 blur-[30px]" />
      </div>
    </>
  );
}
