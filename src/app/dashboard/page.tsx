import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { DashboardPatientsView } from '@/components/DashboardPatientsView';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    redirect('/login');
  }

  const [{ data: patients }, { data: profile }] = await Promise.all([
    supabase
      .from('patients')
      .select('id, full_name, age, blood_group, breakfast_time, conditions, allergies')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .single(),
  ]);

  const userDisplayName =
    profile?.full_name?.trim() ||
    (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    'Caregiver';

  return (
    <DashboardPatientsView
      initialPatients={patients || []}
      userDisplayName={userDisplayName}
    />
  );
}
