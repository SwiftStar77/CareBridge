'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, Loader2, CheckCircle2 } from 'lucide-react';

interface SeedSampleButtonProps {
  variant?: 'primary' | 'secondary';
}

export function SeedSampleButton({ variant = 'primary' }: SeedSampleButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSeed = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/seed', {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success && data.patient_id) {
        setDone(true);
        router.push(`/patients/${data.patient_id}/schedule`);
        router.refresh();
      } else {
        alert(data.error || 'Failed to seed sample patient.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error executing seed action.');
    } finally {
      setLoading(false);
    }
  };

  const isPrimary = variant === 'primary';

  return (
    <button
      onClick={handleSeed}
      disabled={loading || done}
      className={`inline-flex items-center px-3.5 py-2 rounded-md text-sm font-semibold transition-colors shadow-2xs focus:outline-none focus:ring-2 focus:ring-amber ${
        isPrimary
          ? 'bg-amber text-espresso hover:bg-amber-dark hover:text-cream'
          : 'bg-cream border border-espresso/20 text-espresso hover:bg-espresso/5'
      } disabled:opacity-60`}
      aria-label="Seed sample patient dataset for preview"
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
          <span>Seeding Data...</span>
        </>
      ) : done ? (
        <>
          <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-700" aria-hidden="true" />
          <span>Seeded!</span>
        </>
      ) : (
        <>
          <Sparkles className="w-4 h-4 mr-1.5" aria-hidden="true" />
          <span>Sample Data Preview</span>
        </>
      )}
    </button>
  );
}
