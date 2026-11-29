import { Activity } from 'lucide-react';

export default function Loading() {
  return (
    <main className="min-h-screen bg-cream text-espresso" aria-busy="true" aria-live="polite">
      <div className="sticky top-0 z-40 border-b border-espresso/10 bg-sand">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-terracotta text-cream"><Activity className="h-4 w-4" /></span>
            <span className="font-bold">CareBridge</span>
          </div>
          <div className="hidden items-center gap-2 md:flex">{Array.from({ length: 4 }).map((_, i) => <span key={i} className="h-8 w-20 animate-pulse rounded-md bg-espresso/5" />)}</div>
          <span className="h-8 w-20 animate-pulse rounded-md bg-espresso/5" />
        </div>
      </div>
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6" role="status">
        <div className="mb-6 flex items-center gap-3 text-sm font-medium text-muted"><Activity className="h-4 w-4 animate-pulse text-terracotta" /><span>Loading CareBridge…</span></div>
        <div className="mb-6 h-8 w-56 animate-pulse rounded bg-espresso/5" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="rounded-xl border border-espresso/10 bg-white/60 p-5"><div className="mb-4 h-5 w-2/3 animate-pulse rounded bg-espresso/5" /><div className="mb-2 h-4 w-full animate-pulse rounded bg-espresso/5" /><div className="h-4 w-1/2 animate-pulse rounded bg-espresso/5" /></div>)}</div>
      </section>
    </main>
  );
}