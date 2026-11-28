import React, { useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CampaignPerformancePoint } from '../types';

interface CampaignPerformanceChartProps {
  series: CampaignPerformancePoint[];
  deliveryRatePct: number | null;
  conversionRatePct: number | null;
  totalSent: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: CampaignPerformancePoint;
  }>;
}

function ChartTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1.5">
      <div className="font-display font-semibold text-slate-900 border-b border-slate-100 pb-1">
        {pt.label} ({pt.date})
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="text-slate-600">Messages Sent</span>
        <span className="font-mono font-semibold text-slate-900 tabular-nums">{pt.messagesSent}</span>
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="text-slate-600">Delivery Rate</span>
        <span className="font-mono font-semibold text-emerald-700 tabular-nums">{pt.deliveryRate}%</span>
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="text-slate-600">Conversion Rate</span>
        <span className="font-mono font-semibold text-amber-700 tabular-nums">{pt.conversionRate}%</span>
      </div>
    </div>
  );
}

export function CampaignPerformanceChart({
  series,
  deliveryRatePct,
  conversionRatePct,
  totalSent,
}: CampaignPerformanceChartProps) {
  const [windowDays, setWindowDays] = useState<30 | 7>(30);
  const [metricView, setMetricView] = useState<'all' | 'volume' | 'rates'>('all');

  const visibleData = windowDays === 7 ? series.slice(-7) : series;
  const windowSent = visibleData.reduce((sum, p) => sum + p.messagesSent, 0);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Campaign Performance ({windowDays}-Day Trend)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Daily messages sent, delivery rate, and read/engagement conversion rate from dispatched campaigns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setWindowDays(30)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                windowDays === 30 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              30 Days
            </button>
            <button
              type="button"
              onClick={() => setWindowDays(7)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                windowDays === 7 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Days
            </button>
          </div>

          <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setMetricView('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                metricView === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Metrics
            </button>
            <button
              type="button"
              onClick={() => setMetricView('volume')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                metricView === 'volume' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Messages Sent
            </button>
            <button
              type="button"
              onClick={() => setMetricView('rates')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                metricView === 'rates' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rates (%)
            </button>
          </div>
        </div>
      </div>

      {/* Inline Metric Summary Row */}
      <div className="grid grid-cols-3 gap-4 text-xs border-b border-slate-100 pb-3">
        <div>
          <span className="text-slate-500">Messages Sent ({windowDays}d)</span>
          <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {windowSent.toLocaleString()}
          </div>
        </div>
        <div>
          <span className="text-slate-500">Overall Delivery Rate</span>
          <div className="mt-0.5 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
            {deliveryRatePct !== null ? `${deliveryRatePct}%` : '0%'}
          </div>
        </div>
        <div>
          <span className="text-slate-500">Overall Conversion Rate</span>
          <div className="mt-0.5 font-mono text-sm font-semibold text-amber-700 tabular-nums">
            {conversionRatePct !== null ? `${conversionRatePct}%` : '0%'}
          </div>
        </div>
      </div>

      {/* Recharts Visualization */}
      <div className="w-full h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={visibleData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={{ stroke: '#e2e8f0' }}
              minTickGap={18}
            />
            <YAxis
              yAxisId="left"
              allowDecimals={false}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              domain={[0, 100]}
              unit="%"
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip content={<ChartTooltip />} />
            <Legend
              wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
              iconType="circle"
            />
            {(metricView === 'all' || metricView === 'volume') && (
              <Bar
                yAxisId="left"
                dataKey="messagesSent"
                name="Messages Sent"
                fill="#16a34a"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
              />
            )}
            {(metricView === 'all' || metricView === 'rates') && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="deliveryRate"
                name="Delivery Rate (%)"
                stroke="#0f172a"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#0f172a' }}
                activeDot={{ r: 4 }}
              />
            )}
            {(metricView === 'all' || metricView === 'rates') && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="conversionRate"
                name="Conversion Rate (%)"
                stroke="#d97706"
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={{ r: 2.5, fill: '#d97706' }}
                activeDot={{ r: 4 }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {totalSent === 0 && (
        <div className="text-xs text-slate-500">
          No campaigns have been dispatched yet. Dispatch an approved campaign to populate live daily volume and rate curves.
        </div>
      )}
    </section>
  );
}
