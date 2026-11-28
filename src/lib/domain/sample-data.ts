/**
 * Realistic Multi-Day Sample Patient Seeder
 * Used for evaluation preview and testing without requiring manual typing.
 */

export const SAMPLE_PATIENT = {
  full_name: 'Margaret Hughes',
  age: 68,
  blood_group: 'O+',
  allergies: ['Penicillin', 'Sulfa drugs'],
  conditions: ['Type 2 Diabetes', 'Hypertension', 'Mild Osteoarthritis'],
  emergency_contact_name: 'Robert Hughes (Son)',
  emergency_contact_phone: '+1 555-019-2831',
  emergency_contact: 'Robert Hughes (Son) (+1 555-019-2831)',
  breakfast_time: '08:00',
  lunch_time: '13:00',
  dinner_time: '19:30',
  bedtime_time: '22:00',
  pillbox_device_id: 'CARE-PBX-4091',
};

export const SAMPLE_MEDICATIONS = [
  {
    drug_name: 'Metformin Hydrochloride',
    dosage: '500 mg',
    frequency_type: 'twice_daily',
    meal_timing: 'after_meal',
    scheduled_times: ['08:30', '20:00'],
    is_sos: false,
    strip_match_status: 'MATCHED',
    verification_status: 'VERIFIED',
    verification_reason: null,
    is_active: true,
  },
  {
    drug_name: 'Lisinopril',
    dosage: '10 mg',
    frequency_type: 'once_daily',
    meal_timing: 'after_meal',
    scheduled_times: ['08:30'],
    is_sos: false,
    strip_match_status: 'MATCHED',
    verification_status: 'VERIFIED',
    verification_reason: null,
    is_active: true,
  },
  {
    drug_name: 'Atorvastatin Calcium',
    dosage: '20 mg',
    frequency_type: 'once_daily',
    meal_timing: 'bedtime',
    scheduled_times: ['22:00'],
    is_sos: false,
    strip_match_status: 'MATCHED',
    verification_status: 'VERIFIED',
    verification_reason: null,
    is_active: true,
  },
  {
    drug_name: 'Paracetamol',
    dosage: '650 mg',
    frequency_type: 'as_needed_sos',
    meal_timing: 'anytime',
    scheduled_times: [],
    is_sos: true,
    strip_match_status: 'MATCHED',
    verification_status: 'VERIFIED',
    verification_reason: 'As-needed for joint discomfort or headache',
    is_active: true,
  },
  {
    drug_name: 'Glimepiride',
    dosage: '1 mg',
    frequency_type: 'once_daily',
    meal_timing: 'before_meal',
    scheduled_times: ['07:30'],
    is_sos: false,
    strip_match_status: 'MISMATCH',
    verification_status: 'NEEDS_REVIEW',
    verification_reason: 'Strip packaging indicates 2mg whereas prescription appears to read 1mg. Clinician confirmation required.',
    is_active: false,
  },
];

export function generateSampleHistoricalData() {
  const checkins = [];
  const checkinDays = [
    { daysAgo: 6, severity: 7, energy: 4, bp: '138/88', glucose: '142 mg/dL', transcript: 'Mild knee stiffness and morning fatigue after walking.', summary: 'Elevated morning glucose, moderate joint pain reported.' },
    { daysAgo: 5, severity: 6, energy: 5, bp: '134/86', glucose: '136 mg/dL', transcript: 'Knee feels slightly better with hot compress.', summary: 'Gradual reduction in discomfort, blood pressure stabilizing.' },
    { daysAgo: 4, severity: 5, energy: 6, bp: '130/84', glucose: '128 mg/dL', transcript: 'Slept well, took evening Metformin on time.', summary: 'Glucose improved toward target range, energy levels rising.' },
    { daysAgo: 3, severity: 5, energy: 6, bp: '128/82', glucose: '124 mg/dL', transcript: 'Good appetite, no dizzy spells today.', summary: 'Stable readings, consistent routine maintained.' },
    { daysAgo: 2, severity: 4, energy: 7, bp: '126/80', glucose: '120 mg/dL', transcript: 'Walked in the park for 20 minutes without joint pain.', summary: 'Positive physical mobility response, vitals within target.' },
    { daysAgo: 1, severity: 3, energy: 8, bp: '124/80', glucose: '118 mg/dL', transcript: 'Feeling energetic, morning blood pressure normal.', summary: 'Significant symptom resolution, optimal blood pressure.' },
    { daysAgo: 0, severity: 3, energy: 8, bp: '122/78', glucose: '115 mg/dL', transcript: 'Routine check-in: Feeling comfortable, medications tolerated well.', summary: 'Sustained clinical stability across all monitored metrics.' },
  ];

  for (const item of checkinDays) {
    const d = new Date();
    d.setDate(d.getDate() - item.daysAgo);
    const dateStr = d.toISOString().split('T')[0];

    checkins.push({
      checkin_date: dateStr,
      severity_score: item.severity,
      energy_score: item.energy,
      vitals_json: {
        blood_pressure: item.bp,
        blood_glucose: item.glucose,
        heart_rate: '72 bpm',
      },
      voice_transcript: item.transcript,
      ai_summary: item.summary,
    });
  }

  return { checkins };
}
