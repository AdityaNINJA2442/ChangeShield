import React from 'react';
import { formatQty, formatRs } from '../lib/format';
import type { Part } from '../types';

function PartSvgIcon({ partId, role }: { partId: string; role: 'old' | 'new' }) {
  const isGasket = partId.toUpperCase().includes('GASKET') || partId.toUpperCase().includes('GSK');
  const isBracket = partId.toUpperCase().includes('BRK');
  const accent = role === 'new' ? 'var(--chart-new)' : 'var(--chart-old)';

  if (isGasket) {
    return (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="4" y="8" width="24" height="16" rx="5" stroke={accent} strokeWidth="1.75" />
        <circle cx="16" cy="16" r="4.5" stroke={accent} strokeWidth="1.75" />
        <circle cx="8.5" cy="12" r="1.2" fill={accent} />
        <circle cx="23.5" cy="20" r="1.2" fill={accent} />
      </svg>
    );
  }

  if (isBracket) {
    return (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M7 7V23C7 24.1046 7.89543 25 9 25H25"
          stroke={accent}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M12 7V19C12 19.5523 12.4477 20 13 20H25"
          stroke={accent}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="10" cy="10" r="1.2" fill={accent} />
        <circle cx="22" cy="22.5" r="1.2" fill={accent} />
      </svg>
    );
  }

  // Hex bolt / fastener
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <polygon
        points="16,4 23,8 23,14 16,18 9,14 9,8"
        stroke={accent}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <rect x="13" y="17" width="6" height="11" rx="1.5" stroke={accent} strokeWidth="1.75" />
      <line x1="13" y1="21" x2="19" y2="21" stroke={accent} strokeWidth="1.25" />
      <line x1="13" y1="24" x2="19" y2="24" stroke={accent} strokeWidth="1.25" />
    </svg>
  );
}

export function PartIdentityCard({
  part,
  role,
  onHandQty,
  maxRefQty = 5000,
}: {
  part?: Part;
  role: 'old' | 'new';
  onHandQty: number;
  maxRefQty?: number;
}) {
  const partId = part?.id ?? 'PART';
  const ratio = Math.max(0.06, Math.min(1, onHandQty / Math.max(1, maxRefQty)));
  const r = 16;
  const circ = 2 * Math.PI * r;
  const strokeDashoffset = circ * (1 - ratio);

  return (
    <div className="ct-card flex items-center justify-between gap-4 p-4">
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-lg shrink-0"
          style={{
            backgroundColor: role === 'new' ? 'var(--secondary-accent-tint)' : 'var(--neutral-tint)',
          }}
        >
          <PartSvgIcon partId={partId} role={role} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[var(--text-3)]">
            <span>{role === 'old' ? 'Retiring part' : 'New part'}</span>
            {part && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{formatRs(part.unitCost)}/u</span>
              </>
            )}
          </div>
          <div className="font-mono text-sm font-semibold text-[var(--text)] truncate">
            {partId}
          </div>
          {part?.name && (
            <div className="text-xs text-[var(--text-2)] truncate">{part.name}</div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <div className="text-right">
          <div className="font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
            {formatQty(onHandQty)}
          </div>
          <div className="text-[11px] text-[var(--text-3)]">on hand</div>
        </div>
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r={r}
            fill="none"
            stroke="var(--border)"
            strokeWidth="3.5"
          />
          <circle
            cx="20"
            cy="20"
            r={r}
            fill="none"
            stroke={role === 'new' ? 'var(--chart-new)' : 'var(--chart-old)'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={strokeDashoffset}
            transform="rotate(-90 20 20)"
          />
        </svg>
      </div>
    </div>
  );
}
