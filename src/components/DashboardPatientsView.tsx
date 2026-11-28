'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { SeedSampleButton } from '@/components/SeedSampleButton';
import {
  UserPlus,
  CalendarClock,
  Camera,
  LineChart,
  FileText,
  Clock,
  Heart,
  Trash2,
  Loader2,
  AlertCircle,
} from 'lucide-react';

export interface DashboardPatient {
  id: string;
  full_name: string;
  age: number | null;
  blood_group: string | null;
  breakfast_time: string;
  conditions: string[] | null;
  allergies: string[] | null;
}

export function DashboardPatientsView({
  initialPatients,
  userDisplayName,
}: {
  initialPatients: DashboardPatient[];
  userDisplayName?: string;
}) {
  const router = useRouter();
  const [patients, setPatients] = useState<DashboardPatient[]>(initialPatients);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmDelete = async (patientId: string) => {
    setDeleteError(null);
    setDeletingId(patientId);

    try {
      const res = await fetch(`/api/patients/${patientId}`, {
        method: 'DELETE',
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete patient profile.');
      }

      setPatients((prev) => prev.filter((p) => p.id !== patientId));
      setConfirmingId(null);
      router.refresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to delete patient profile.';
      setDeleteError(msg);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <Navbar
        patients={patients.map((p) => ({ id: p.id, full_name: p.full_name }))}
        userDisplayName={userDisplayName}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 animate-page-in">
        {/* Header */}
        <div className="pb-5 sm:pb-6 border-b border-espresso/15 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-espresso">
              Patient Profiles &amp; Schedules
            </h1>
            <p className="mt-1 text-sm text-espresso-muted">
              Select a patient profile to manage prescriptions, schedules, and clinical briefs.
            </p>
          </div>
          {patients.length > 0 && (
            <Link
              href="/patients/new"
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 sm:py-2 rounded-md bg-terracotta text-cream text-sm font-semibold hover:bg-terracotta-dark transition-colors shadow-xs shrink-0"
            >
              <UserPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
              <span>Add New Patient</span>
            </Link>
          )}
        </div>

        {deleteError && (
          <div className="mt-6 p-3.5 rounded-lg bg-terracotta/10 border border-terracotta/30 flex items-center space-x-2 text-xs font-medium text-terracotta-dark">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{deleteError}</span>
          </div>
        )}

        {/* Empty State when no patients exist */}
        {patients.length === 0 ? (
          <div className="mt-12 text-center py-16 px-4 bg-sand rounded-xl border border-espresso/15">
            <div className="w-16 h-16 mx-auto rounded-full bg-cream border border-espresso/15 flex items-center justify-center text-espresso/60 mb-4">
              <Heart className="w-8 h-8 text-terracotta" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold text-espresso">No Patient Profiles Yet</h3>
            <p className="mt-2 text-sm text-espresso-muted max-w-md mx-auto leading-relaxed">
              Create your first patient profile to begin capturing prescriptions and organizing medication schedules, or instantly seed a realistic multi-day sample patient for testing.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/patients/new"
                className="inline-flex items-center px-4 py-2 rounded-md bg-terracotta text-cream text-sm font-semibold hover:bg-terracotta-dark transition-colors shadow-xs"
              >
                <UserPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                <span>Add New Patient</span>
              </Link>
              <SeedSampleButton variant="secondary" />
            </div>
          </div>
        ) : (
          /* Patients Grid */
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {patients.map((patient) => {
              const isConfirming = confirmingId === patient.id;
              const isDeleting = deletingId === patient.id;

              return (
                <div
                  key={patient.id}
                  className="bg-sand rounded-lg border border-espresso/15 shadow-xs p-6 flex flex-col justify-between hover:border-terracotta/40 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-xl font-bold text-espresso">{patient.full_name}</h2>
                        <div className="mt-1 flex items-center space-x-2 text-xs text-espresso-muted">
                          <span>Age: {patient.age ?? 'N/A'}</span>
                          <span>•</span>
                          <span>Blood: {patient.blood_group || 'N/A'}</span>
                        </div>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-cream border border-espresso/15 text-espresso">
                          <Clock className="w-3 h-3 mr-1 text-espresso-muted" aria-hidden="true" />
                          {patient.breakfast_time}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmingId(isConfirming ? null : patient.id);
                          }}
                          aria-label={`Delete ${patient.full_name}`}
                          title={`Delete ${patient.full_name}`}
                          className="p-1.5 rounded bg-cream border border-espresso/15 text-espresso-muted hover:text-terracotta-dark hover:border-terracotta/40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Delete Confirmation */}
                    {isConfirming && (
                      <div className="mt-3 p-3 rounded-md bg-cream border border-terracotta/40 space-y-2">
                        <p className="text-xs font-semibold text-espresso">
                          Delete {patient.full_name} and all their prescriptions, schedules, and logs?
                        </p>
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmingId(null)}
                            className="px-2.5 py-1 rounded text-xs font-medium bg-sand border border-espresso/20 text-espresso hover:bg-espresso/5"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleConfirmDelete(patient.id)}
                            className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold bg-terracotta text-cream hover:bg-terracotta-dark disabled:opacity-60"
                          >
                            {isDeleting ? (
                              <>
                                <Loader2 className="w-3 h-3 mr-1 animate-spin" aria-hidden="true" />
                                <span>Deleting...</span>
                              </>
                            ) : (
                              <span>Confirm Delete</span>
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Conditions & Allergies Tags */}
                    <div className="mt-4 space-y-2">
                      {patient.conditions && patient.conditions.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {patient.conditions.map((c: string, idx: number) => (
                            <span
                              key={idx}
                              className="inline-block px-2 py-0.5 rounded text-xs bg-cream border border-espresso/10 text-espresso font-medium"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}

                      {patient.allergies && patient.allergies.length > 0 && (
                        <div className="text-xs text-amber-dark font-medium">
                          Allergies: {patient.allergies.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Action Navigation Grid */}
                  <div className="mt-6 pt-4 border-t border-espresso/10 grid grid-cols-2 gap-2">
                    <Link
                      href={`/patients/${patient.id}/schedule`}
                      className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md text-xs font-semibold bg-terracotta text-cream hover:bg-terracotta-dark transition-colors shadow-2xs"
                    >
                      <CalendarClock className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      <span>Schedule</span>
                    </Link>

                    <Link
                      href={`/patients/${patient.id}/intake`}
                      className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md text-xs font-semibold bg-cream border border-espresso/20 text-espresso hover:bg-espresso/5 transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      <span>Intake</span>
                    </Link>

                    <Link
                      href={`/patients/${patient.id}/tracker`}
                      className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md text-xs font-semibold bg-cream border border-espresso/20 text-espresso hover:bg-espresso/5 transition-colors"
                    >
                      <LineChart className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      <span>Tracker</span>
                    </Link>

                    <Link
                      href={`/patients/${patient.id}/brief`}
                      className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md text-xs font-semibold bg-cream border border-espresso/20 text-espresso hover:bg-espresso/5 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      <span>Brief</span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
