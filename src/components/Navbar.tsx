'use client';

import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import {
  Activity,
  LayoutDashboard,
  Camera,
  CalendarClock,
  LineChart,
  FileText,
  LogOut,
  Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface NavbarProps {
  currentPatientId?: string;
  patients?: Array<{ id: string; full_name: string }>;
  userDisplayName?: string;
}

export function Navbar({ currentPatientId, patients = [], userDisplayName }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  // Keep an active patient context whenever patients exist so primary navigation stays persistent
  const activePatientId = currentPatientId || patients[0]?.id;

  const getCurrentSubRoute = () => {
    if (pathname.includes('/intake')) return 'intake';
    if (pathname.includes('/tracker')) return 'tracker';
    if (pathname.includes('/brief')) return 'brief';
    return 'schedule';
  };

  const navLinks = activePatientId
    ? [
        {
          href: `/dashboard`,
          label: 'Dashboard',
          icon: LayoutDashboard,
          active: pathname === '/dashboard',
        },
        {
          href: `/patients/${activePatientId}/intake`,
          label: 'Capture Intake',
          icon: Camera,
          active: pathname.includes('/intake'),
        },
        {
          href: `/patients/${activePatientId}/schedule`,
          label: 'Dose Schedule',
          icon: CalendarClock,
          active: pathname.includes('/schedule'),
        },
        {
          href: `/patients/${activePatientId}/tracker`,
          label: 'Condition Tracker',
          icon: LineChart,
          active: pathname.includes('/tracker'),
        },
        {
          href: `/patients/${activePatientId}/brief`,
          label: 'Doctor Brief',
          icon: FileText,
          active: pathname.includes('/brief'),
        },
      ]
    : [
        {
          href: `/dashboard`,
          label: 'Dashboard',
          icon: LayoutDashboard,
          active: pathname === '/dashboard',
        },
      ];


  // Warm the next route's client bundle and route data for snappier tab switches.
  useEffect(() => {
    navLinks.forEach((link) => router.prefetch(link.href));
  }, [router, activePatientId, pathname]);
  return (
    <header className="sticky top-0 z-40 bg-sand border-b border-espresso/15 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 md:h-16 gap-2">
          {/* Logo & Persistent Patient Switcher */}
          <div className="flex items-center space-x-2.5 shrink-0">
            <NextLink
              href="/dashboard"
              className="flex items-center space-x-2 text-espresso font-bold text-lg xl:text-xl tracking-tight hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <div className="w-8 h-8 xl:w-9 xl:h-9 rounded-md bg-terracotta text-cream flex items-center justify-center shadow-sm shrink-0">
                <Activity className="w-4 h-4 xl:w-5 xl:h-5" aria-hidden="true" />
              </div>
              <span className="text-espresso">CareBridge</span>
            </NextLink>

            {/* Persistent Patient Switcher */}
            {patients.length > 0 && (
              <div className="hidden md:flex items-center ml-2 pl-2.5 border-l border-espresso/20 space-x-1.5">
                <Users className="w-4 h-4 text-espresso/60 shrink-0" aria-hidden="true" />
                <label htmlFor="patient-nav-select" className="sr-only">
                  Switch Patient Profile
                </label>
                <select
                  id="patient-nav-select"
                  value={activePatientId || ''}
                  onChange={(e) => {
                    const newId = e.target.value;
                    if (!newId) return;
                    const subRoute = getCurrentSubRoute();
                    router.push(`/patients/${newId}/${subRoute}`);
                  }}
                  className="bg-cream border border-espresso/20 text-espresso text-xs font-medium rounded-md px-2 py-1.5 max-w-[130px] truncate focus:ring-2 focus:ring-terracotta focus:outline-none"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Single-Line Navigation Links */}
          <nav
            className="hidden lg:flex items-center space-x-0.5 xl:space-x-1"
            aria-label="Main Navigation"
          >
            {navLinks.map((link) => {
              const Icon = link.icon;
              return (
                <NextLink
                  key={link.href}
                  href={link.href}
                  className={`inline-flex items-center whitespace-nowrap px-2 xl:px-2.5 py-1.5 rounded-md text-xs xl:text-sm font-medium transition-colors ${
                    link.active
                      ? 'bg-terracotta text-cream shadow-xs'
                      : 'text-espresso/80 hover:text-espresso hover:bg-espresso/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 xl:w-4 xl:h-4 mr-1.5 shrink-0" aria-hidden="true" />
                  <span>{link.label}</span>
                </NextLink>
              );
            })}
          </nav>

          {/* User & Sign Out */}
          <div className="flex items-center space-x-2 shrink-0">
            {userDisplayName && (
              <span
                className="hidden xl:inline-block text-xs font-semibold text-espresso/80 truncate max-w-[140px]"
                data-testid="navbar-user-name"
              >
                {userDisplayName}
              </span>
            )}
            <button
              onClick={handleSignOut}
              className="inline-flex items-center whitespace-nowrap px-2.5 py-1.5 border border-espresso/20 rounded-md text-xs xl:text-sm font-medium text-espresso bg-cream hover:bg-espresso/5 transition-colors focus:ring-2 focus:ring-terracotta focus:outline-none"
              aria-label="Sign out of CareBridge"
            >
              <LogOut className="w-3.5 h-3.5 xl:w-4 xl:h-4 mr-1.5 shrink-0" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

          {/* Mobile / Tablet Sub-Navigation Bar */}
          <div className="flex lg:hidden flex-col gap-2 py-2 border-t border-espresso/10">
            {patients.length > 0 && (
              <div className="flex md:hidden items-center gap-2">
                <Users className="w-3.5 h-3.5 text-espresso/60 shrink-0" aria-hidden="true" />
                <select
                  aria-label="Switch Patient Profile"
                  value={activePatientId || ''}
                  onChange={(e) => {
                    const newId = e.target.value;
                    if (!newId) return;
                    router.push(`/patients/${newId}/${getCurrentSubRoute()}`);
                  }}
                  className="flex-1 bg-cream border border-espresso/20 text-espresso text-xs font-semibold rounded-md px-2.5 py-2 focus:ring-2 focus:ring-terracotta focus:outline-none"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <nav
              className="flex items-center overflow-x-auto gap-1.5 pb-0.5"
              aria-label="Mobile Navigation"
            >
              {navLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <NextLink
                    key={link.href}
                    href={link.href}
                    className={`inline-flex items-center whitespace-nowrap px-3 py-2 rounded-md text-xs font-semibold transition-all duration-200 min-h-[38px] shrink-0 ${
                      link.active
                        ? 'bg-terracotta text-cream shadow-xs'
                        : 'bg-cream/60 text-espresso/85 hover:text-espresso hover:bg-espresso/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                    <span>{link.label}</span>
                  </NextLink>
                );
              })}
            </nav>
          </div>
      </div>
    </header>
  );
}
