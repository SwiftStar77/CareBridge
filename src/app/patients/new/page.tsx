'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  User,
  Clock,
  Shield,
  ArrowLeft,
  Save,
  AlertCircle,
  Phone,
} from 'lucide-react';
import { BLOOD_GROUPS, PatientInputSchema } from '@/lib/domain/patient';

function RequiredBadge() {
  return (
    <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-terracotta/15 text-terracotta-dark">
      Required
    </span>
  );
}

function OptionalBadge() {
  return (
    <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-cream border border-espresso/15 text-espresso-muted">
      Optional
    </span>
  );
}

export default function NewPatientPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [allergies, setAllergies] = useState('');
  const [conditions, setConditions] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [pillboxDeviceId, setPillboxDeviceId] = useState('');
  // Use a stable SSR default, then suggest this device's zone after hydration.
  const [timezone, setTimezone] = useState('UTC');
  useEffect(() => {
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  }, []);

  // Daily Routine Anchors
  const [breakfastTime, setBreakfastTime] = useState('08:30');
  const [lunchTime, setLunchTime] = useState('13:30');
  const [dinnerTime, setDinnerTime] = useState('20:30');
  const [bedtimeTime, setBedtimeTime] = useState('22:30');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    const allergyArray = allergies
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const conditionArray = conditions
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedAge = age.trim() === '' ? undefined : Number(age);

    const payload = {
      full_name: fullName.trim(),
      age: parsedAge,
      blood_group: bloodGroup.trim(),
      allergies: allergyArray,
      conditions: conditionArray,
      emergency_contact_name: emergencyContactName.trim(),
      emergency_contact_phone: emergencyContactPhone.trim(),
      breakfast_time: breakfastTime,
      lunch_time: lunchTime,
      dinner_time: dinnerTime,
      bedtime_time: bedtimeTime,
      timezone,
      pillbox_device_id: pillboxDeviceId.trim() || null,
    };

    const clientCheck = PatientInputSchema.safeParse(payload);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of clientCheck.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setErrorMsg(clientCheck.error.issues[0]?.message || 'Please complete all required fields.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(clientCheck.data),
      });

      const data = await res.json();
      if (res.status === 401) {
        router.push('/login');
        return;
      }

      if (!res.ok) {
        if (data.fieldErrors && typeof data.fieldErrors === 'object') {
          const mapped: Record<string, string> = {};
          for (const [k, v] of Object.entries(data.fieldErrors)) {
            if (Array.isArray(v) && v[0]) mapped[k] = String(v[0]);
          }
          setFieldErrors(mapped);
        }
        setErrorMsg(data.error || 'Failed to save patient profile.');
      } else if (data.patient) {
        router.push(`/patients/${data.patient.id}/schedule`);
        router.refresh();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save patient profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center text-sm font-semibold text-espresso/70 hover:text-espresso"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-espresso">
            Create Patient Profile
          </h1>
          <p className="mt-1 text-sm text-espresso-muted">
            Configure patient demographics, chronic conditions, and daily routine anchors.
          </p>
          <p className="mt-2 text-xs text-espresso-muted bg-sand px-3 py-2 rounded-md border border-espresso/15">
            <span className="font-bold text-terracotta-dark">Required</span> fields must all be completed before saving.{' '}
            <span className="font-semibold text-espresso">Optional</span> fields (Known Drug Allergies and Smart Pill Box) may be left blank.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-lg bg-terracotta/10 border border-terracotta/30 flex items-start space-x-2 text-sm text-terracotta-dark"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Section 1: Demographics — ALL REQUIRED */}
          <div className="bg-sand p-6 rounded-lg border border-espresso/15 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-espresso/10 pb-3">
              <div className="flex items-center space-x-2">
                <User className="w-5 h-5 text-terracotta" aria-hidden="true" />
                <h2 className="text-base font-bold text-espresso">Patient Demographics</h2>
              </div>
              <span className="text-[11px] font-semibold text-terracotta-dark">All fields required</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="patient-fullname" className="block text-xs font-semibold text-espresso">
                  Full Name
                  <RequiredBadge />
                </label>
                <input
                  id="patient-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Margaret Hughes"
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.full_name && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.full_name}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="patient-timezone" className="block text-xs font-semibold text-espresso">
                  Patient Timezone
                  <RequiredBadge />
                </label>
                <input
                  id="patient-timezone"
                  type="text"
                  list="patient-timezone-options"
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="e.g. Asia/Kolkata"
                  autoComplete="off"
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                <datalist id="patient-timezone-options">
                  {['UTC','Asia/Kolkata','Asia/Dubai','Asia/Singapore','Asia/Tokyo','Asia/Karachi','Europe/London','Europe/Paris','Europe/Berlin','America/New_York','America/Chicago','America/Denver','America/Los_Angeles','America/Toronto','Australia/Sydney','Pacific/Auckland'].map((zone) => (
                    <option key={zone} value={zone} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-espresso-muted">
                  Medication times, routine anchors, and exported calendar events use this IANA timezone, not the caregiver device timezone.
                </p>
                {fieldErrors.timezone && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.timezone}</p>
                )}
              </div>
              <div>
                <label htmlFor="patient-age" className="block text-xs font-semibold text-espresso">
                  Age (Years)
                  <RequiredBadge />
                </label>
                <input
                  id="patient-age"
                  type="number"
                  required
                  min="0"
                  max="130"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="e.g. 68"
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.age && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.age}</p>
                )}
              </div>

              <div>
                <label htmlFor="patient-blood" className="block text-xs font-semibold text-espresso">
                  Blood Group
                  <RequiredBadge />
                </label>
                <select
                  id="patient-blood"
                  required
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
                {fieldErrors.blood_group && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.blood_group}</p>
                )}
              </div>

              <div>
                <label htmlFor="patient-emergency-name" className="block text-xs font-semibold text-espresso">
                  Emergency Contact Name
                  <RequiredBadge />
                </label>
                <input
                  id="patient-emergency-name"
                  type="text"
                  required
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="e.g. Robert Hughes (Son)"
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.emergency_contact_name && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">
                    {fieldErrors.emergency_contact_name}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="patient-emergency-phone" className="block text-xs font-semibold text-espresso">
                  Emergency Contact Phone
                  <RequiredBadge />
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-espresso/40">
                    <Phone className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    id="patient-emergency-phone"
                    type="tel"
                    required
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="e.g. +1 555-019-2831"
                    className="block w-full pl-9 pr-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                  />
                </div>
                {fieldErrors.emergency_contact_phone && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">
                    {fieldErrors.emergency_contact_phone}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Clinical Details */}
          <div className="bg-sand p-6 rounded-lg border border-espresso/15 shadow-xs space-y-4">
            <div className="flex items-center space-x-2 border-b border-espresso/10 pb-3">
              <Shield className="w-5 h-5 text-terracotta" aria-hidden="true" />
              <h2 className="text-base font-bold text-espresso">Clinical Background</h2>
            </div>

            <div>
              <label htmlFor="patient-conditions" className="block text-xs font-semibold text-espresso">
                Chronic Conditions (comma-separated)
                <RequiredBadge />
              </label>
              <input
                id="patient-conditions"
                type="text"
                required
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                placeholder="Type 2 Diabetes, Hypertension, Osteoarthritis"
                className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
              />
              {fieldErrors.conditions && (
                <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.conditions}</p>
              )}
            </div>

            <div>
              <label htmlFor="patient-allergies" className="block text-xs font-semibold text-espresso">
                Known Drug Allergies (comma-separated)
                <OptionalBadge />
              </label>
              <input
                id="patient-allergies"
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="Penicillin, Sulfa drugs"
                className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="patient-pillbox" className="block text-xs font-semibold text-espresso">
                Smart Pill Box Device ID
                <OptionalBadge />
              </label>
              <input
                id="patient-pillbox"
                type="text"
                value={pillboxDeviceId}
                onChange={(e) => setPillboxDeviceId(e.target.value)}
                placeholder="e.g. CARE-PBX-4091"
                className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
              />
              <span className="mt-1 text-xs text-espresso-muted block">
                Hardware integration is optional; leave empty if not using an IoT pillbox.
              </span>
            </div>
          </div>

          {/* Section 3: Routine Anchors — ALL REQUIRED */}
          <div className="bg-sand p-6 rounded-lg border border-espresso/15 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-espresso/10 pb-3">
              <div className="flex items-center space-x-2">
                <Clock className="w-5 h-5 text-terracotta" aria-hidden="true" />
                <h2 className="text-base font-bold text-espresso">Daily Routine Anchors</h2>
              </div>
              <span className="text-[11px] font-semibold text-terracotta-dark">All fields required</span>
            </div>
            <p className="text-xs text-espresso-muted">
              Prescription meal timings (e.g. &quot;after breakfast&quot; or &quot;before dinner&quot;) map directly to these anchor times.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <label htmlFor="anchor-breakfast" className="block text-xs font-semibold text-espresso">
                  Breakfast Time
                  <RequiredBadge />
                </label>
                <input
                  id="anchor-breakfast"
                  type="time"
                  required
                  value={breakfastTime}
                  onChange={(e) => setBreakfastTime(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.breakfast_time && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.breakfast_time}</p>
                )}
              </div>

              <div>
                <label htmlFor="anchor-lunch" className="block text-xs font-semibold text-espresso">
                  Lunch Time
                  <RequiredBadge />
                </label>
                <input
                  id="anchor-lunch"
                  type="time"
                  required
                  value={lunchTime}
                  onChange={(e) => setLunchTime(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.lunch_time && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.lunch_time}</p>
                )}
              </div>

              <div>
                <label htmlFor="anchor-dinner" className="block text-xs font-semibold text-espresso">
                  Dinner Time
                  <RequiredBadge />
                </label>
                <input
                  id="anchor-dinner"
                  type="time"
                  required
                  value={dinnerTime}
                  onChange={(e) => setDinnerTime(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.dinner_time && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.dinner_time}</p>
                )}
              </div>

              <div>
                <label htmlFor="anchor-bedtime" className="block text-xs font-semibold text-espresso">
                  Bedtime
                  <RequiredBadge />
                </label>
                <input
                  id="anchor-bedtime"
                  type="time"
                  required
                  value={bedtimeTime}
                  onChange={(e) => setBedtimeTime(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
                />
                {fieldErrors.bedtime_time && (
                  <p className="mt-1 text-xs text-terracotta-dark font-medium">{fieldErrors.bedtime_time}</p>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-4">
            <Link
              href="/dashboard"
              className="px-4 py-2 border border-espresso/20 rounded-md text-sm font-semibold text-espresso bg-cream hover:bg-espresso/5 transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center px-6 py-2 rounded-md text-sm font-semibold text-cream bg-terracotta hover:bg-terracotta-dark shadow-xs transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
              <span>{loading ? 'Saving...' : 'Save Patient Profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
