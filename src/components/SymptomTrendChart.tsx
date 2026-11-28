'use client';

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

export interface CheckinChartPoint {
  checkin_date: string;
  severity_score: number;
  energy_score?: number;
  voice_transcript?: string | null;
  vitals_json?: {
    blood_pressure?: string;
    blood_glucose?: string;
    heart_rate?: string;
  } | null;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: CheckinChartPoint & { shortDate: string } }>;
}

function WarmTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;

  const vitalsParts: string[] = [];
  if (pt.vitals_json?.blood_pressure) vitalsParts.push(`BP: ${pt.vitals_json.blood_pressure}`);
  if (pt.vitals_json?.blood_glucose) vitalsParts.push(`Glucose: ${pt.vitals_json.blood_glucose}`);
  if (pt.vitals_json?.heart_rate) vitalsParts.push(`HR: ${pt.vitals_json.heart_rate}`);

  return (
    <div className="bg-cream border border-espresso/20 rounded-md p-3 shadow-md text-xs text-espresso max-w-[240px]">
      <div className="font-bold text-espresso border-b border-espresso/10 pb-1 mb-1.5">
        {pt.checkin_date}
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-espresso-muted">Symptom Severity:</span>
          <span className="font-bold text-terracotta">{pt.severity_score} / 10</span>
        </div>
        {typeof pt.energy_score === 'number' && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-espresso-muted">Energy &amp; Comfort:</span>
            <span className="font-bold text-amber-dark">{pt.energy_score} / 10</span>
          </div>
        )}
        {vitalsParts.length > 0 && (
          <div className="pt-1 border-t border-espresso/10 text-[11px] text-espresso">
            {vitalsParts.join(' | ')}
          </div>
        )}
        {pt.voice_transcript && (
          <p className="pt-1 border-t border-espresso/10 text-[11px] text-espresso-muted leading-snug line-clamp-3">
            {pt.voice_transcript}
          </p>
        )}
      </div>
    </div>
  );
}

export function SymptomTrendChart({ checkins }: { checkins: CheckinChartPoint[] }) {
  const data = checkins.map((c) => ({
    ...c,
    shortDate: c.checkin_date ? c.checkin_date.slice(5) : '',
  }));

  return (
    <div
      className="w-full h-56"
      role="region"
      aria-label="Interactive symptom severity trend chart"
      data-testid="symptom-trend-chart"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: -16, bottom: 4 }}>
          <CartesianGrid stroke="#231815" strokeOpacity={0.1} strokeDasharray="3 3" />
          <XAxis
            dataKey="shortDate"
            tick={{ fill: '#5C4942', fontSize: 11 }}
            axisLine={{ stroke: '#231815', strokeOpacity: 0.2 }}
            tickLine={false}
          />
          <YAxis
            domain={[1, 10]}
            ticks={[1, 3, 5, 7, 10]}
            tick={{ fill: '#5C4942', fontSize: 11 }}
            axisLine={{ stroke: '#231815', strokeOpacity: 0.2 }}
            tickLine={false}
          />
          <Tooltip content={<WarmTooltip />} />
          <Area
            type="monotone"
            dataKey="severity_score"
            name="Symptom Severity"
            stroke="#D95D39"
            strokeWidth={2.5}
            fill="#E89B2D"
            fillOpacity={0.18}
            activeDot={{ r: 6, fill: '#D95D39', stroke: '#FFF9F2', strokeWidth: 2 }}
            dot={{ r: 4, fill: '#FFF9F2', stroke: '#D95D39', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
