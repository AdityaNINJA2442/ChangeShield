import React from 'react';
import { diffDaysISO, formatShortDate, formatWeekdayDisplayDate } from '../../lib/dates';
import { AnimatedNumber } from '../ui';
import type { MonteCarloResult } from '../../types';

export function DeliveryRiskGauge({
  mc,
  planningDate,
  threshold,
  onDark = false,
}: {
  mc: MonteCarloResult;
  planningDate: string;
  threshold: number;
  onDark?: boolean;
}) {
  const pct = Math.round(mc.onTimeProbability * 100);
  const meets = mc.onTimeProbability >= threshold;
  const strokeColor = meets
    ? 'var(--success)'
    : mc.onTimeProbability >= 0.45
      ? 'var(--caution)'
      : 'var(--risk)';

  // Semicircle geometry: center (140, 130), radius 104
  const radius = 104;
  const cx = 140;
  const cy = 130;
  const arcLen = Math.PI * radius;
  const dashOffset = arcLen * (1 - Math.max(0, Math.min(1, mc.onTimeProbability)));

  // Threshold marker angle on semicircle (0 = left 180deg, 1 = right 0deg)
  const threshAngle = Math.PI * (1 - threshold);
  const tx1 = cx + (radius - 10) * Math.cos(threshAngle);
  const ty1 = cy - (radius - 10) * Math.sin(threshAngle);
  const tx2 = cx + (radius + 10) * Math.cos(threshAngle);
  const ty2 = cy - (radius + 10) * Math.sin(threshAngle);

  // Arrival timeline marker positions
  const dP50 = Math.max(1, diffDaysISO(planningDate, mc.p50ArrivalDate));
  const dNeed = Math.max(1, diffDaysISO(planningDate, mc.neededByDate));
  const dP90 = Math.max(dP50 + 1, diffDaysISO(planningDate, mc.p90ArrivalDate));
  const maxSpan = Math.max(dP50, dNeed, dP90, 14) + 2;

  const p50Pct = Math.min(88, Math.max(10, (dP50 / maxSpan) * 100));
  const needPct = Math.min(88, Math.max(12, (dNeed / maxSpan) * 100));
  const p90Pct = Math.min(90, Math.max(12, (dP90 / maxSpan) * 100));
  const staggerP90 = Math.abs(p90Pct - p50Pct) < 24;

  const mainText = onDark ? 'var(--hero-text)' : 'var(--text)';
  const subText = onDark ? 'var(--hero-text-2)' : 'var(--text-2)';

  return (
    <div className="flex flex-col items-center space-y-5">
      {/* Semicircular Radial Gauge */}
      <div className="relative flex flex-col items-center">
        <svg
          width="280"
          height="156"
          viewBox="0 0 280 156"
          className="max-w-full h-auto"
          role="img"
          aria-label={`On-time delivery probability ${pct}%`}
        >
          {/* Background track */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="var(--border-strong)"
            strokeOpacity={0.5}
            strokeWidth="16"
            strokeLinecap="round"
          />
          {/* Progress arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={strokeColor}
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
          {/* Threshold tick */}
          <line
            x1={tx1}
            y1={ty1}
            x2={tx2}
            y2={ty2}
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>

        <div className="absolute bottom-2 text-center">
          <div
            className="font-display text-5xl font-bold leading-none"
            style={{ color: mainText }}
          >
            <AnimatedNumber value={pct} formatter={(n) => `${Math.round(n)}%`} />
          </div>
          <div
            className="mt-1 text-xs font-medium"
            style={{ color: subText }}
          >
            chance of arriving in time
          </div>
        </div>
      </div>

      {/* P50 / Needed-By / P90 Arrival Timeline Beneath Gauge */}
      <div className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4">
        <div className={`relative ${staggerP90 ? 'h-20' : 'h-16'}`}>
          {/* Base Track */}
          <div className="absolute inset-x-2 top-6 h-1.5 rounded-full bg-[var(--border)]" />

          {/* Span bar between P50 and P90 */}
          <div
            className="absolute top-6 h-1.5 rounded-full bg-[var(--chart-old)] opacity-60"
            style={{
              left: `${Math.min(p50Pct, p90Pct)}%`,
              width: `${Math.max(4, Math.abs(p90Pct - p50Pct))}%`,
            }}
          />

          {/* Needed By Marker */}
          <div
            className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${needPct}%` }}
          >
            <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)] whitespace-nowrap">
              Need {formatShortDate(mc.neededByDate)}
            </span>
            <span className="mt-0.5 h-3 w-0.5 bg-[var(--accent)]" />
          </div>

          {/* P50 Marker */}
          <div
            className="absolute top-5 -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${p50Pct}%` }}
          >
            <span className="h-3.5 w-3.5 rounded-full border-2 border-[var(--surface)] bg-[var(--success)]" />
            <span
              className="mt-1 font-mono text-[10px] whitespace-nowrap"
              style={{ color: mainText }}
            >
              P50 {formatShortDate(mc.p50ArrivalDate)}
            </span>
          </div>

          {/* P90 Marker */}
          <div
            className="absolute top-5 -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${p90Pct}%` }}
          >
            <span className="h-3.5 w-3.5 rounded-full border-2 border-[var(--surface)] bg-[var(--risk)]" />
            <span
              className={`${staggerP90 ? 'mt-5' : 'mt-1'} font-mono text-[10px] whitespace-nowrap`}
              style={{ color: subText }}
            >
              P90 {formatShortDate(mc.p90ArrivalDate)}
            </span>
          </div>
        </div>

        <div
          className="mt-2 flex flex-wrap justify-between gap-2 text-[11px]"
          style={{ color: subText }}
        >
          <span>Target threshold: {Math.round(threshold * 100)}%</span>
          <span>
            Likely window: {formatWeekdayDisplayDate(mc.p50ArrivalDate)} –{' '}
            {formatWeekdayDisplayDate(mc.p90ArrivalDate)}
          </span>
        </div>
      </div>
    </div>
  );
}
