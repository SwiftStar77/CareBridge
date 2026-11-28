# CareBridge — Multimodal Medication & Care Plan Navigator

CareBridge is a full-stack clinical caregiving assistant built with **Next.js 14 (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL + SSR Auth + RLS)**, and **Google Gemini**. It bridges messy, real-world patient inputs—handwritten prescriptions, medicine strip photographs, and spoken voice notes—into verified, routine-anchored medication schedules, persistent dose alerts, longitudinal symptom tracking, and 1-page clinician handoff briefs.

---

## 1. Challenge Vertical & User Persona

- **Vertical:** Healthcare / Patient Medication Adherence & Caregiver Coordination.
- **Primary Persona:** **Family Caregivers & Post-Discharge Patients** (e.g., an adult child managing chronic conditions such as hypertension and Type 2 diabetes for an aging parent, or a patient coordinating multi-drug regimens across breakfast, lunch, dinner, and bedtime).
- **Problem Addressed:** Caregivers routinely receive handwritten prescriptions, blister-pack strips without clear instructions, and verbal doctor notes. Translating those into accurate daily schedules—and summarizing adherence + vitals before the next doctor visit—is error-prone and stressful.

---

## 2. Approach & Decision-Making Logic

CareBridge combines **server-side multimodal AI extraction** with **deterministic clinical safety gates** and **human-in-the-loop verification**:

1. **Multimodal Intake + Safety Gates (Human-in-the-Loop):**
   - Users capture photos (camera or upload), record voice notes, or attach PDFs/audio clips and preview raw media/audio before and alongside AI extraction.
   - Server-side Gemini (`@google/genai`) extracts structured JSON validated by **Zod** (`src/lib/gemini/schema.ts`).
   - Deterministic safety rules (`normalizeExtractedMedicines`) automatically flag any item as `NEEDS_REVIEW` if extraction confidence `< 0.85`, dosage is missing, strip/prescription mismatch is detected, or drug names are ambiguous.
2. **Routine-Anchored Scheduling (12-Hour AM/PM & Specific Meal Labels):**
   - Rather than rigid clock guesses, CareBridge maps frequency + specific meal anchors (`Before Breakfast`, `After Breakfast`, `Before Lunch`, `After Lunch`, `Before Dinner`, `After Dinner`, `At Bedtime`, `Anytime`) against each patient's personal routine anchors (`src/lib/domain/schedule.ts`).
   - Updating routine anchors prompts the caregiver whether to recalculate existing medication times, while manual per-dose time adjustments preserve existing `TAKEN`, `SNOOZED`, and `MISSED` dose logs (`src/lib/domain/dose-matching.ts`).
3. **Background-Resilient Due-Dose Monitoring:**
   - A global `AlertsProvider` runs an unthrottled **Web Worker ticker** (`src/lib/audio/worker-timer.ts`) checking the device's system clock every 2 seconds so background browser tabs are not throttled.
   - When a dose becomes due, CareBridge triggers a rapid repeating **Web Audio API** chime (`src/lib/audio/chime.ts`), recurring browser notifications (`Notification` API), and a sticky alert banner until the user clicks **Taken**, **Snooze 15m**, **Missed**, or turns off alerts.
4. **Quota-Efficient Check-In-Gated Gemini Insights:**
   - Personalized Condition Insights (`src/app/api/brief/insights/route.ts`) compute a deterministic fingerprint from the patient's latest check-in (`src/lib/domain/insights-cache.ts`) and cache results in PostgreSQL + browser storage (`src/lib/domain/insights-client-cache.ts`).
   - Insights remain persisted across tab switches and page reloads and lock regeneration until a new check-in is logged, preventing redundant Gemini API calls.
5. **Privacy & Security by Design:**
   - Zero raw media storage: prescription photos and voice recordings are processed strictly in server memory and never persisted to disk or object storage.
   - Every table (`profiles`, `patients`, `prescriptions`, `medications`, `dose_logs`, `condition_checkins`) enforces `owner_id = auth.uid()` and PostgreSQL **Row-Level Security (RLS)** with `ON DELETE CASCADE` on patient deletion.
   - Case-insensitive unique usernames (`profiles.username`) and persistent SSR session cookies (`@supabase/ssr`).

---

## 3. How CareBridge Works End-to-End

1. **Authenticate & Onboard (`/login`, `/dashboard`, `/patients/new`):**
   - Caregivers sign up with a unique username or sign in with email/password.
   - Protected routes redirect unauthenticated users to `/login` on the server; protected `/api/*` routes return `401`.
   - Caregivers create patient profiles (demographics, allergies, conditions, routine meal anchors) or seed a realistic multi-day sample patient.
2. **Capture Intake (`/patients/[id]/intake`):**
   - Capture live camera photos, record voice memos, or upload images/PDFs/audio with live visual & `<audio>` playback previews.
   - Review extracted medications alongside source previews and transcription, edit any flagged rows, and confirm to persist to PostgreSQL.
3. **Dose Schedule & Alerts (`/patients/[id]/schedule`):**
   - View today's compiled dose slots in 12-hour `AM/PM` format with specific meal labels, log `Taken` / `Snooze 15m` / `Missed`, adjust individual dose times or routine anchors, edit/delete medications, export `.ics` calendar reminders, and toggle persistent Browser Alerts.
4. **Condition Tracker (`/patients/[id]/tracker`):**
   - Record daily symptom severity, energy, vitals, and voice/report check-ins (with live audio/image preview), visualize 7/14/30-day adherence & Recharts recovery trends, and generate check-in-gated Gemini insights.
5. **1-Page Doctor Visit Brief (`/patients/[id]/brief`):**
   - Print-ready (`DD/MM/YYYY` formatted) clinical handoff summary combining demographics, allergies, 7/30-day adherence, verified regimen, inline clinician review/confirmation for flagged items, recent check-ins, and shared Gemini insights, plus one-click **Copy Summary** and **Print / Save PDF**.

---

## 4. Assumptions & Disclaimers

- **Clinical Disclaimer:** CareBridge is a medication organization, adherence tracking, and clinical handoff preparation tool—**not** a diagnostic engine or prescribing authority. All AI-extracted schedules require human verification before activation.
- **Browser Audio & Notification Behavior:** Modern browsers require at least one user gesture (e.g., clicking **Browser Alerts On** or interacting with the page) to unlock the Web Audio API `AudioContext` and grant `Notification` permission. In-app chimes and notifications remain active while the browser session/tab is open; `.ics` calendar export provides device-level offline reminders.
- **Transient Media Processing:** Uploaded images, PDFs, and recorded audio clips are held only in browser memory for preview and sent directly over HTTPS to server-side API routes for Gemini inference, then discarded.

---

## 5. Smart Pill Box (Future Vision & How It Will Work)

To close the loop between digital reminders and physical pill consumption, CareBridge is architected to pair with a **Smart Pill Box** hardware companion:

1. **Compartment-Level Sensing:**
   - Each daily/meal-anchored compartment (Breakfast, Lunch, Dinner, Bedtime) integrates a **Hall-effect / micro-switch lid sensor** paired with **optical IR or micro-load weight sensors** to detect when a compartment is opened and whether pills were physically removed.
2. **BLE / Wi-Fi Connectivity with CareBridge:**
   - An ultra-low-power **ESP32 / nRF52** microcontroller syncs the patient's verified CareBridge schedule over **Bluetooth Low Energy (BLE)** (via Web Bluetooth / mobile companion) or **Wi-Fi HTTPS** (`POST /api/hardware/dose-events` authenticated via scoped device tokens).
3. **Automated Physical Dose-Taken Confirmation:**
   - When a scheduled dose window opens, the Smart Pill Box illuminates the target compartment LED and emits a gentle local buzzer. Opening the compartment and removing the dose automatically logs `status = 'TAKEN'` with `source = 'SMART_PILLBOX'` in CareBridge's `dose_logs` table—eliminating manual button taps for elderly patients.
4. **Caregiver Alerts for Unopened or Missed Compartments:**
   - If a compartment remains unopened past the grace window (e.g., 30 minutes after the scheduled anchor), the pill box notifies CareBridge, triggering immediate caregiver notifications and flagging the missed slot on the live schedule board.
5. **Refill & Adherence Telemetry:**
   - Weight/IR compartment counts and lid-open timestamps feed directly into CareBridge's Condition Tracker and 1-Page Doctor Brief, giving physicians objective hardware-verified adherence metrics alongside proactive low-pill refill alerts.

---

## 6. Local Development & Testing

```bash
# Install dependencies
npm install

# Run unit & integration test suite (Vitest)
npm test

# Run production build check
npm run build
```

Required environment variables (`.env.local`, never committed):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
