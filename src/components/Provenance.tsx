import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, CheckCircle2, ExternalLink, X, XCircle } from 'lucide-react';
import { PROVENANCE_CITATIONS, type ProvenanceCitationId } from '../data/provenance';
import type { ProvenanceLevel } from '../types';

const LEVEL_STYLES: Record<
  ProvenanceLevel,
  { bg: string; fg: string; border: string; dot: string }
> = {
  Published: {
    bg: 'var(--success-tint)',
    fg: 'var(--success-text)',
    border: 'var(--success)',
    dot: 'var(--success)',
  },
  Calibrated: {
    bg: 'var(--accent-tint)',
    fg: 'var(--accent-text)',
    border: 'var(--accent)',
    dot: 'var(--accent)',
  },
  Illustrative: {
    bg: 'var(--caution-tint)',
    fg: 'var(--caution-text)',
    border: 'var(--caution)',
    dot: 'var(--caution)',
  },
};

export function ProvenanceChip({
  citationId,
  labelOverride,
  onDark = false,
  onOpenCitation,
}: {
  citationId: ProvenanceCitationId;
  labelOverride?: ProvenanceLevel;
  onDark?: boolean;
  onOpenCitation: (citationId: ProvenanceCitationId) => void;
}) {
  const citation = PROVENANCE_CITATIONS[citationId];
  const level = labelOverride ?? citation.level;
  const style = LEVEL_STYLES[level];

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpenCitation(citationId);
      }}
      aria-label={`View data source: ${level} — ${citation.sourceTag}`}
      title={`${level}: ${citation.sourceTag} (click for citation details)`}
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] whitespace-nowrap shrink-0 ${
        onDark ? 'backdrop-blur-xs' : ''
      }`}
      style={{
        backgroundColor: onDark ? 'var(--hero-card)' : style.bg,
        color: onDark ? 'var(--hero-text)' : style.fg,
        borderColor: onDark ? 'var(--hero-border)' : style.border,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: style.dot }}
      />
      <span>{level}</span>
      <BookOpen className="h-2.5 w-2.5 opacity-75 shrink-0" strokeWidth={2} />
    </button>
  );
}

export function ProvenanceCitationModal({
  citationId,
  onClose,
  onOpenDataSources,
}: {
  citationId: ProvenanceCitationId | null;
  onClose: () => void;
  onOpenDataSources?: () => void;
}) {
  const citation = citationId ? PROVENANCE_CITATIONS[citationId] : null;
  const style = citation ? LEVEL_STYLES[citation.level] : null;

  return (
    <AnimatePresence>
      {citation && style && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Source citation: ${citation.dataGroup}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 font-mono text-[10px] font-semibold"
                    style={{
                      backgroundColor: style.bg,
                      color: style.fg,
                      borderColor: style.border,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: style.dot }}
                    />
                    {citation.level}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-3)]">
                    {citation.dataGroup}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold text-[var(--text)] leading-snug">
                  {citation.sourceTag}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close source citation"
                className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)] shrink-0"
              >
                <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-4 p-6 text-xs">
              <p className="leading-relaxed text-[var(--text-2)]">{citation.summary}</p>

              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--success-text)]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span>What was taken from this source</span>
                </div>
                <ul className="space-y-1.5 text-[var(--text)] leading-relaxed">
                  {citation.whatWasTaken.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 rounded-full bg-[var(--success)] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--risk-text)]">
                  <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span>What was NOT taken from this source</span>
                </div>
                <ul className="space-y-1.5 text-[var(--text-2)] leading-relaxed">
                  {citation.whatWasNotTaken.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 rounded-full bg-[var(--risk)] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-raised)] px-6 py-3.5">
              {onOpenDataSources ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDataSources();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  <span>View all on Data &amp; Sources</span>
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              ) : (
                <span />
              )}

              <button type="button" onClick={onClose} className="ct-btn-primary !h-9 text-xs">
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
