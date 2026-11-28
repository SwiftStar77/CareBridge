import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  Activity,
  ArrowRight,
  Camera,
  Mic,
  CalendarCheck2,
  LineChart,
  FileText,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect('/dashboard');
  }
  return (
    <div className="flex-1 flex flex-col bg-cream text-espresso">
      {/* Top Bar */}
      <header className="border-b border-espresso/15 bg-sand px-4 sm:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-2 font-bold text-xl text-espresso">
          <div className="w-9 h-9 rounded-md bg-terracotta text-cream flex items-center justify-center">
            <Activity className="w-5 h-5" aria-hidden="true" />
          </div>
          <span>CareBridge</span>
        </div>
        <div className="flex items-center space-x-3">
          <Link
            href="/login"
            className="inline-flex items-center px-4 py-2 rounded-md bg-terracotta text-cream font-medium text-sm hover:bg-terracotta-dark transition-colors shadow-xs"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 flex flex-col items-center text-center">
        <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-sand border border-espresso/15 text-espresso mb-6">
          <ShieldCheck className="w-3.5 h-3.5 text-terracotta mr-1.5" aria-hidden="true" />
          <span>Multimodal Patient Medication & Recovery Navigator</span>
        </div>

        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-espresso max-w-4xl">
          Bridge Messy Patient Inputs into Structured, Verified Care Plans
        </h1>

        <p className="mt-6 text-lg sm:text-xl text-espresso-muted max-w-3xl leading-relaxed">
          Transform handwritten prescriptions, medicine strip photos, and spoken voice notes into verified medication schedules, timely audio alerts, and print-ready doctor visit briefs.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/login"
            className="inline-flex items-center px-6 py-3 rounded-md bg-terracotta text-cream font-semibold text-base hover:bg-terracotta-dark transition-colors shadow-md"
          >
            <span>Launch CareBridge Workspace</span>
            <ArrowRight className="w-5 h-5 ml-2" aria-hidden="true" />
          </Link>
        </div>

        {/* Clinical Safety Disclaimer Box */}
        <div className="mt-12 max-w-3xl w-full p-4 rounded-lg bg-sand border border-amber/40 text-left flex items-start space-x-3 shadow-xs">
          <AlertTriangle className="w-5 h-5 text-amber shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs sm:text-sm text-espresso">
            <span className="font-semibold text-espresso">Clinical Safety Boundary: </span>
            CareBridge is a medication organization, adherence tracking, and clinical summary tool—not an autonomous diagnosis or prescribing authority. Unclear extractions are flagged for human review before alarms are scheduled.
          </div>
        </div>

        {/* Feature Grid */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6 w-full text-left">
          {/* Card 1 */}
          <div className="p-6 rounded-lg bg-sand border border-espresso/15 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-md bg-terracotta/10 text-terracotta flex items-center justify-center mb-4">
                <Camera className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-espresso mb-2">Multimodal Intake</h3>
              <p className="text-sm text-espresso-muted leading-relaxed">
                Direct in-app camera capture for prescriptions and pill strips, plus live browser voice recording with Gemini analysis.
              </p>
            </div>
            <div className="mt-4 pt-4 border-t border-espresso/10 flex items-center text-xs font-semibold text-espresso">
              <CheckCircle2 className="w-3.5 h-3.5 text-terracotta mr-1.5" aria-hidden="true" />
              <span>Routine Anchor Time Mapping</span>
            </div>
          </div>

          {/* Card 2 */}
          <div className="p-6 rounded-lg bg-sand border border-espresso/15 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-md bg-amber/15 text-amber-dark flex items-center justify-center mb-4">
                <CalendarCheck2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-espresso mb-2">Dose Alerts & Adherence</h3>
              <p className="text-sm text-espresso-muted leading-relaxed">
                Track today&apos;s scheduled doses, log Taken/Snooze/Missed actions, trigger audible Web Audio chimes, and export RFC-5545 calendar files.
              </p>
            </div>
            <div className="mt-4 pt-4 border-t border-espresso/10 flex items-center text-xs font-semibold text-espresso">
              <CheckCircle2 className="w-3.5 h-3.5 text-amber-dark mr-1.5" aria-hidden="true" />
              <span>One-Click .ics Calendar Alarms</span>
            </div>
          </div>

          {/* Card 3 */}
          <div className="p-6 rounded-lg bg-sand border border-espresso/15 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-md bg-terracotta/10 text-terracotta flex items-center justify-center mb-4">
                <FileText className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-espresso mb-2">Doctor Visit Brief</h3>
              <p className="text-sm text-espresso-muted leading-relaxed">
                Generate a clean, print-ready 1-page clinical summary of active medications, adherence trajectory, and vitals trend.
              </p>
            </div>
            <div className="mt-4 pt-4 border-t border-espresso/10 flex items-center text-xs font-semibold text-espresso">
              <CheckCircle2 className="w-3.5 h-3.5 text-terracotta mr-1.5" aria-hidden="true" />
              <span>Print-Optimized Clinical Handoff</span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-espresso/15 bg-sand py-6 px-4 text-center text-xs text-espresso-muted">
        CareBridge &copy; 2026. Production Medication Adherence & Clinical Summary Platform.
      </footer>
    </div>
  );
}
