export default function Loading() {
  return (
    <div
      className="min-h-screen overflow-x-hidden fog-atmosphere-bg"
      aria-busy="true"
      aria-label="Loading Fogline connection monitor"
    >
      <div className="h-14 border-b border-white/10 bg-[#0B1220]" />
      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-5 sm:px-6 lg:px-8">
        <div className="h-14 animate-pulse rounded-xl bg-white/80 motion-reduce:animate-none" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-[#E2E8F0] bg-white motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="h-32 animate-pulse rounded-2xl bg-[#0B1220]/90 motion-reduce:animate-none" />
        <div className="space-y-4">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-52 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white motion-reduce:animate-none"
            />
          ))}
        </div>
      </main>
    </div>
  );
}
