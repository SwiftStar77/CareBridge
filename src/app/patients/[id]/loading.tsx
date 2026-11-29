import { Activity, CalendarClock } from 'lucide-react';

export default function PatientSectionLoading() {
  return (
    <main className="min-h-screen bg-cream text-espresso" aria-busy="true" aria-live="polite">
      <div className="sticky top-0 z-40 border-b border-espresso/10 bg-sand">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-md bg-terracotta text-cream"><Activity className="h-4 w-4" /></span><span className="font-bold">CareBridge</span></div>
          <div className="hidden items-center gap-2 md:flex">{Array.from({ length: 5 }).map((_, i) => <span key={i} className="h-8 w-24 animate-pulse rounded-md bg-espresso/5" />)}</div>
          <span className="h-8 w-20 animate-pulse rounded-md bg-espresso/5" />
        </div>
      </div>
      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-6" role="status">
        <div className="mb-5 flex items-center gap-2 text-sm font-medium text-muted"><CalendarClock className="h-4 w-4 animate-pulse text-terracotta" />Loading patient workspace…</div>
        <div className="mb-5 h-8 w-64 animate-pulse rounded bg-espresso/5" />
        <div className="mb-6 h-24 animate-pulse rounded-xl border border-espresso/10 bg-white/60" />
        <div className="grid gap-4 md:grid-cols-2"><div className="h-56 animate-pulse rounded-xl border border-espresso/10 bg-white/60" /><div className="h-56 animate-pulse rounded-xl border border-espresso/10 bg-white/60" /></div>
      </section>
    </main>
  );
}