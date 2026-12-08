import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Filter, Search } from 'lucide-react';
import { formatTimestamp } from '../lib/format';
import { normalizeRole, useCurrentRole } from '../lib/roles';
import { AiBadge, EmptyState } from '../components/ui';
import type { AuditEntry } from '../types';

export function AuditTrailPage({ auditLog }: { auditLog: AuditEntry[] }) {
  const { role, user } = useCurrentRole();
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | AuditEntry['category']>('all');
  const [search, setSearch] = useState('');

  const filtered = auditLog.filter((entry) => {
    if (scope === 'mine') {
      const sameRole = normalizeRole(entry.role) === role;
      const sameActor = entry.actor === user.name || entry.actor === role;
      if (!sameRole && !sameActor) return false;
    }
    if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        entry.changeId.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.outcome.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q) ||
        (entry.reason?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const hasActiveFilter = categoryFilter !== 'all' || search.trim().length > 0;

  return (
    <div className="space-y-5">
      <div className="ct-card flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-1">
            {(
              [
                ['all', 'All events'],
                ['mine', 'My activity'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setScope(key)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  scope === key
                    ? 'bg-[var(--ink)] text-[var(--ink-fg)] dark:bg-[var(--accent)] dark:text-[var(--accent-fg)]'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="text-sm font-medium text-[var(--text-2)]">
            <span className="font-mono font-semibold text-[var(--text)]">
              {filtered.length}
            </span>{' '}
            {filtered.length === 1 ? 'event' : 'events'}
            {scope === 'mine' ? ` for ${user.name}` : ' recorded'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          className="ct-btn-ghost h-9 px-3 text-xs"
        >
          <Filter className="h-3.5 w-3.5 text-[var(--text-2)]" strokeWidth={1.5} />
          <span>{filtersOpen ? 'Hide filters' : hasActiveFilter ? 'Filter (active)' : 'Filter'}</span>
        </button>
      </div>

      {filtersOpen && (
        <div className="ct-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['all', 'All'],
                ['decision', 'Decisions'],
                ['task', 'Tasks'],
                ['scenario', 'Plan tests'],
                ['ai', 'AI assistance'],
                ['data', 'Data updates'],
                ['auth', 'Sign-in & roles'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === key
                    ? 'bg-[var(--ink)] text-[var(--ink-fg)] dark:bg-[var(--accent)] dark:text-[var(--accent-fg)]'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-3)]"
              strokeWidth={1.5}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search change ID, person, note..."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] py-1.5 pl-8 pr-3 text-xs text-[var(--text)] placeholder-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching events"
          description={
            scope === 'mine'
              ? `No activity recorded yet for ${user.name}, or clear active filters.`
              : 'Clear the search query or show all event categories.'
          }
          actionLabel="Show all events"
          onAction={() => {
            setScope('all');
            setCategoryFilter('all');
            setSearch('');
          }}
        />
      ) : (
        <div className="ct-card divide-y divide-[var(--border)] overflow-hidden">
          {filtered.map((entry, idx) => (
            <motion.div
              key={entry.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, delay: Math.min(idx * 0.025, 0.2) }}
              className="space-y-1.5 px-6 py-4 text-xs hover:bg-[var(--surface-raised)] transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[var(--text-2)]">
                  <span className="font-mono text-[var(--text-3)]">
                    {formatTimestamp(entry.timestamp)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="rounded border border-[var(--border)] bg-[var(--neutral-tint)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text)]">
                    {entry.changeId}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {entry.actor} ({entry.role})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {entry.category === 'ai' && <AiBadge />}
                  {entry.aiMeta?.groundingPassed !== undefined && (
                    <span
                      className="font-mono text-[11px] font-medium"
                      style={{
                        color: entry.aiMeta.groundingPassed
                          ? 'var(--success-text)'
                          : 'var(--text-3)',
                      }}
                    >
                      {entry.aiMeta.groundingPassed ? 'Numbers verified' : 'Template used'}
                    </span>
                  )}
                </div>
              </div>

              <p className="text-sm font-semibold text-[var(--text)]">{entry.action}</p>
              <p className="text-[var(--text-2)]">{entry.outcome}</p>

              {(entry.beforeState || entry.afterState) && (
                <p className="font-mono text-[11px] text-[var(--text-3)]">
                  {entry.beforeState ?? '—'} → {entry.afterState ?? '—'}
                </p>
              )}
              {entry.reason && (
                <p className="text-[var(--text-2)]">Note: &ldquo;{entry.reason}&rdquo;</p>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
