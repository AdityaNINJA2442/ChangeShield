import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Lock,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { AiError } from '../ai/client';
import type { ChangeStatus, RiskLevel } from '../types';

export function AnimatedNumber({
  value,
  formatter = (n) => Math.round(n).toLocaleString('en-IN'),
  className = '',
  duration = 400,
}: {
  value: number;
  formatter?: (n: number) => string;
  className?: string;
  duration?: number;
}) {
  const safeValue = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState(safeValue);
  const prevRef = useRef(safeValue);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = safeValue;
    if (startVal === endVal) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(endVal);
      prevRef.current = endVal;
      return;
    }

    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + (endVal - startVal) * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplay(endVal);
        prevRef.current = endVal;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [safeValue, duration]);

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return <span className={`tabular-nums ${className}`}>-</span>;
  }

  return <span className={`tabular-nums ${className}`}>{formatter(display)}</span>;
}

export function PageStage({
  children,
  stageKey,
}: {
  children: React.ReactNode;
  stageKey: string;
}) {
  return (
    <motion.div
      key={stageKey}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Dual-theme editorial hero headline:
 * - Light mode: very large, light-weight (300) clean display typography on warm sand
 * - Dark mode: white + cobalt (#1558C9) with ONE single emphasized word in acid lime italic serif
 */
export function HeroHeadline({
  text,
  emphasizeWord,
  secondaryWords = [],
  className = '',
}: {
  text: string;
  emphasizeWord?: string;
  secondaryWords?: string[];
  className?: string;
}) {
  const empNorm = emphasizeWord?.toLowerCase().replace(/[^a-z0-9]/g, '');
  const secSet = new Set(secondaryWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  let emphasizedOnce = false;

  const tokens = text.split(/(\s+)/);

  return (
    <h1
      className={`font-display text-3xl sm:text-[42px] font-light dark:font-bold tracking-tight leading-[1.08] text-[var(--hero-text)] ${className}`}
    >
      {tokens.map((tok, idx) => {
        if (/^\s+$/.test(tok)) return tok;
        const clean = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!emphasizedOnce && empNorm && clean === empNorm) {
          emphasizedOnce = true;
          return (
            <span
              key={idx}
              className="dark:font-serif dark:italic dark:font-bold dark:text-[var(--accent)]"
            >
              {tok}
            </span>
          );
        }
        if (clean && secSet.has(clean)) {
          return (
            <span key={idx} className="dark:text-[var(--secondary-accent)]">
              {tok}
            </span>
          );
        }
        return <React.Fragment key={idx}>{tok}</React.Fragment>;
      })}
    </h1>
  );
}

export function HeroBand({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setOffset({ x: Math.round(nx * 12) / 2, y: Math.round(ny * 12) / 2 });
  };

  return (
    <section
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      className={`ct-hero-band scroll-mt-32 ${className}`}
    >
      {/* Light mode: flowing blurred orange/burnt/terracotta silk curves */}
      <div className="ct-hero-silk" aria-hidden="true">
        <svg
          viewBox="0 0 1440 420"
          preserveAspectRatio="none"
          className="h-full w-full opacity-55 blur-2xl"
        >
          <defs>
            <linearGradient id="csSilkPrimary" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--orange)" stopOpacity="0.34" />
              <stop offset="55%" stopColor="var(--terracotta)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--burnt)" stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id="csSilkSecondary" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--burnt)" stopOpacity="0.18" />
              <stop offset="60%" stopColor="var(--orange)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--terracotta)" stopOpacity="0.06" />
            </linearGradient>
          </defs>
          <path
            d="M-80,310 C220,160 440,390 780,220 C1080,70 1280,260 1520,130 L1520,440 L-80,440 Z"
            fill="url(#csSilkPrimary)"
          />
          <path
            d="M420,-40 C660,120 880,10 1160,150 C1310,225 1420,170 1540,80 L1540,-40 Z"
            fill="url(#csSilkSecondary)"
          />
        </svg>
      </div>

      {/* Dark mode: soft radial cobalt backdrop */}
      <div className="ct-hero-cobalt-backdrop" aria-hidden="true" />

      <div
        className="ct-hero-grid"
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
        aria-hidden="true"
      />
      <div className="ct-hero-noise" aria-hidden="true" />
      <div className="ct-hero-glow relative mx-auto max-w-[1200px] px-4 pt-8 pb-20 sm:px-6 lg:pt-10 lg:pb-24">
        {children}
      </div>
    </section>
  );
}

export function DeltaPill({
  label,
  positive,
}: {
  label: string;
  positive: boolean;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 font-mono text-xs font-medium transition-colors duration-200 whitespace-nowrap"
      style={{
        backgroundColor: positive ? 'var(--success-tint)' : 'var(--risk-tint)',
        color: positive ? 'var(--success-text)' : 'var(--risk-text)',
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: positive ? 'var(--success)' : 'var(--risk)' }}
      />
      <span>{label}</span>
    </span>
  );
}

export function FormulaTooltip({
  plainText,
  formula,
  ruleId,
  onDark = false,
}: {
  plainText?: string;
  formula: string;
  ruleId: string;
  onDark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [showCalc, setShowCalc] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Explain ${plainText ?? ruleId}`}
        className={`ml-1.5 inline-flex h-5 w-5 items-center justify-center rounded transition-colors ${
          onDark
            ? 'text-[var(--hero-text-3)] hover:bg-[var(--neutral-tint)] hover:text-[var(--hero-text)]'
            : 'text-[var(--text-3)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]'
        }`}
      >
        <Info className="h-[15px] w-[15px]" strokeWidth={1.5} />
      </button>
      {open && (
        <span
          role="dialog"
          className="absolute top-full right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 text-left text-xs text-[var(--text)] shadow-xl ct-wrap-text"
        >
          <span className="block leading-relaxed text-[var(--text-2)]">
            {plainText ?? formula}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowCalc((s) => !s);
            }}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text)] underline underline-offset-4"
          >
            <span>{showCalc ? 'Hide calculation' : 'Show calculation'}</span>
          </button>
          {showCalc && (
            <span className="mt-2 block rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-[11px] leading-relaxed text-[var(--text-2)]">
              <span className="block text-[10px] text-[var(--text-3)]">{ruleId}</span>
              {formula}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export function StatusTag({ status }: { status: ChangeStatus }) {
  const map: Record<ChangeStatus, { label: string; dot: string; bg: string; fg: string }> = {
    Draft: {
      label: 'Draft',
      dot: 'var(--text-3)',
      bg: 'var(--neutral-tint)',
      fg: 'var(--text-2)',
    },
    'Under Analysis': {
      label: 'In review',
      dot: 'var(--secondary-accent)',
      bg: 'var(--secondary-accent-tint)',
      fg: 'var(--secondary-accent-text)',
    },
    'Awaiting Approval': {
      label: 'Awaiting sign-off',
      dot: 'var(--caution)',
      bg: 'var(--caution-tint)',
      fg: 'var(--caution-text)',
    },
    Approved: {
      label: 'Approved',
      dot: 'var(--success)',
      bg: 'var(--success-tint)',
      fg: 'var(--success-text)',
    },
    Rejected: {
      label: 'Rejected',
      dot: 'var(--risk)',
      bg: 'var(--risk-tint)',
      fg: 'var(--risk-text)',
    },
    Escalated: {
      label: 'Escalation needed',
      dot: 'var(--risk)',
      bg: 'var(--risk-tint)',
      fg: 'var(--risk-text)',
    },
  };
  const cfg = map[status];
  return (
    <span
      style={{ backgroundColor: cfg.bg, color: cfg.fg }}
      className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0"
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cfg.dot }} />
      <span>{cfg.label}</span>
    </span>
  );
}

export function RiskBadge({ risk, feasible = true }: { risk: RiskLevel; feasible?: boolean }) {
  const effective = !feasible ? 'Critical' : risk;
  const label = !feasible
    ? 'Blocked by rules'
    : risk === 'Low'
      ? 'Low risk'
      : risk === 'Medium'
        ? 'Moderate risk'
        : risk === 'High'
          ? 'At risk'
          : 'Critical risk';

  const tone: Record<RiskLevel, { dot: string; bg: string; fg: string }> = {
    Low: { dot: 'var(--success)', bg: 'var(--success-tint)', fg: 'var(--success-text)' },
    Medium: {
      dot: 'var(--secondary-accent)',
      bg: 'var(--secondary-accent-tint)',
      fg: 'var(--secondary-accent-text)',
    },
    High: { dot: 'var(--caution)', bg: 'var(--caution-tint)', fg: 'var(--caution-text)' },
    Critical: { dot: 'var(--risk)', bg: 'var(--risk-tint)', fg: 'var(--risk-text)' },
  };
  const cfg = tone[effective];

  return (
    <span
      style={{ backgroundColor: cfg.bg, color: cfg.fg }}
      className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0"
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cfg.dot }} />
      <span>{label}</span>
    </span>
  );
}

export function AiBadge({
  label = 'AI-assisted',
  onDark = false,
}: {
  label?: string;
  onDark?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
        onDark
          ? 'border border-[var(--hero-border)] bg-[var(--neutral-tint)] text-[var(--hero-text-2)]'
          : 'border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-2)]'
      }`}
    >
      <Sparkles className="h-3 w-3 text-[var(--accent-text)]" strokeWidth={1.75} />
      <span>{label}</span>
    </span>
  );
}

export function Disclosure({
  title,
  subtitle,
  defaultOpen = false,
  rightText,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  rightText?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="ct-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-6 py-4 text-left hover:bg-[var(--surface-raised)] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="h-[18px] w-[18px] text-[var(--text-2)] shrink-0" strokeWidth={1.5} />
          ) : (
            <ChevronRight className="h-[18px] w-[18px] text-[var(--text-2)] shrink-0" strokeWidth={1.5} />
          )}
          <div className="min-w-0">
            <span className="text-sm font-semibold text-[var(--text)]">{title}</span>
            {subtitle && (
              <span className="ml-2 text-xs text-[var(--text-2)] hidden sm:inline">
                {subtitle}
              </span>
            )}
          </div>
        </div>
        {rightText && (
          <span className="font-mono text-xs text-[var(--text-3)] shrink-0">
            {rightText}
          </span>
        )}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="border-t border-[var(--border)] p-6">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="ct-card flex flex-col items-center justify-center px-6 py-12 text-center">
      <svg
        width="40"
        height="40"
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className="mb-3 text-[var(--text-3)]"
      >
        <rect x="6" y="10" width="28" height="20" rx="3" stroke="currentColor" strokeWidth="1.5" />
        <line x1="12" y1="17" x2="28" y2="17" stroke="currentColor" strokeWidth="1.5" />
        <line x1="12" y1="22" x2="22" y2="22" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <p className="font-display text-lg font-semibold text-[var(--text)]">{title}</p>
      <p className="mt-1.5 max-w-md text-sm text-[var(--text-2)]">{description}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="ct-btn-secondary mt-5">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function AnimatedCheckmark({
  size = 14,
  color = 'currentColor',
}: {
  size?: number;
  color?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <motion.path
        d="M3.5 8.5L6.6 11.6L12.8 4.8"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0.3 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      />
    </svg>
  );
}

export function AiThinkingDots({
  label = 'AI is thinking',
  onDark = false,
}: {
  label?: string;
  onDark?: boolean;
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 text-xs font-medium ${
        onDark ? 'text-[var(--hero-text-2)]' : 'text-[var(--text-2)]'
      }`}
    >
      <span>{label}</span>
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
            animate={{ opacity: [0.28, 1, 0.28], y: [0, -2, 0] }}
            transition={{
              duration: 0.9,
              repeat: Infinity,
              delay: i * 0.16,
              ease: 'easeInOut',
            }}
          />
        ))}
      </span>
    </span>
  );
}

export function LockWobbleHint({
  label,
  reason,
  onDark = false,
  className = '',
}: {
  label: string;
  reason: string;
  onDark?: boolean;
  className?: string;
}) {
  const [wobbleTick, setWobbleTick] = useState(0);

  return (
    <motion.button
      type="button"
      onClick={() => setWobbleTick((t) => t + 1)}
      title={reason}
      aria-label={`${label} — ${reason}`}
      animate={
        wobbleTick > 0
          ? { rotate: [0, -10, 10, -6, 6, 0], x: [0, -2, 2, -1, 1, 0] }
          : undefined
      }
      transition={{ duration: 0.34, ease: 'easeInOut' }}
      key={wobbleTick}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs opacity-75 cursor-not-allowed ${
        onDark
          ? 'border-[var(--hero-border)] bg-[var(--neutral-tint)] text-[var(--hero-text-2)]'
          : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-3)]'
      } ${className}`}
    >
      <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      <span className="truncate">{label}</span>
    </motion.button>
  );
}

export function SkeletonScreen() {
  return (
    <div className="space-y-6" aria-label="Loading view">
      <div className="h-52 w-full bg-[var(--hero-bg)]" />
      <div className="mx-auto max-w-[1200px] -mt-10 px-4 sm:px-6 space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="ct-card h-28 p-6">
              <div className="ct-shimmer h-3 w-24 rounded" />
              <div className="ct-shimmer mt-4 h-7 w-20 rounded" />
            </div>
          ))}
        </div>
        <div className="ct-card h-72 p-6">
          <div className="ct-shimmer h-4 w-48 rounded" />
          <div className="ct-shimmer mt-4 h-48 rounded" />
        </div>
      </div>
    </div>
  );
}

export function Toast({
  message,
  variant = 'success',
}: {
  message: string | null;
  variant?: 'success' | 'error';
}) {
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          role={variant === 'error' ? 'alert' : 'status'}
          aria-live={variant === 'error' ? 'assertive' : 'polite'}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-[10px] border border-[var(--tooltip-border)] bg-[var(--tooltip-bg)] px-4 py-2.5 text-xs font-medium text-[var(--tooltip-fg)] shadow-xl"
        >
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded-full shrink-0"
            style={{
              backgroundColor: variant === 'error' ? 'var(--risk)' : 'var(--accent)',
              color: variant === 'error' ? 'var(--ink-fg)' : 'var(--accent-fg)',
            }}
          >
            {variant === 'error' ? (
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.2} />
            ) : (
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
            )}
          </span>
          <span className="ct-wrap-text leading-snug">{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function InlineNotice({
  variant = 'info',
  message,
  actionLabel,
  onAction,
  technical,
  onDark = false,
  className = '',
}: {
  variant?: 'info' | 'warning' | 'error';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  technical?: string;
  onDark?: boolean;
  className?: string;
}) {
  const [techOpen, setTechOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const palette = onDark
    ? variant === 'error'
      ? {
          bg: 'var(--risk-tint)',
          border: 'var(--risk)',
          icon: 'var(--risk-text)',
          text: 'var(--hero-text)',
          sub: 'var(--hero-text-2)',
          action: 'var(--risk-text)',
        }
      : variant === 'warning'
        ? {
            bg: 'var(--caution-tint)',
            border: 'var(--caution)',
            icon: 'var(--caution-text)',
            text: 'var(--hero-text)',
            sub: 'var(--hero-text-2)',
            action: 'var(--accent-text)',
          }
        : {
            bg: 'var(--surface-raised)',
            border: 'var(--hero-border)',
            icon: 'var(--secondary-accent-text)',
            text: 'var(--hero-text)',
            sub: 'var(--hero-text-2)',
            action: 'var(--accent-text)',
          }
    : variant === 'error'
      ? {
          bg: 'var(--risk-tint)',
          border: 'var(--risk)',
          icon: 'var(--risk-text)',
          text: 'var(--text)',
          sub: 'var(--text-2)',
          action: 'var(--risk-text)',
        }
      : variant === 'warning'
        ? {
            bg: 'var(--caution-tint)',
            border: 'var(--caution)',
            icon: 'var(--caution-text)',
            text: 'var(--text)',
            sub: 'var(--text-2)',
            action: 'var(--caution-text)',
          }
        : {
            bg: 'var(--surface-raised)',
            border: 'var(--border)',
            icon: 'var(--secondary-accent-text)',
            text: 'var(--text)',
            sub: 'var(--text-2)',
            action: 'var(--accent-text)',
          };

  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'warning'
        ? AlertTriangle
        : Info;

  const handleCopy = async () => {
    if (!technical) return;
    try {
      await navigator.clipboard.writeText(technical);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
      }}
      className={`rounded-[10px] border px-3.5 py-2.5 text-xs max-w-full min-w-0 ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon
          className="mt-0.5 h-4 w-4 shrink-0"
          style={{ color: palette.icon }}
          strokeWidth={1.75}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="ct-wrap-text leading-relaxed font-medium" style={{ color: palette.text }}>
            {message}
          </p>

          {(actionLabel || technical) && (
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              {actionLabel && onAction && (
                <button
                  type="button"
                  onClick={onAction}
                  className="font-semibold underline underline-offset-4"
                  style={{ color: palette.action }}
                >
                  {actionLabel}
                </button>
              )}

              {technical && (
                <button
                  type="button"
                  onClick={() => setTechOpen((o) => !o)}
                  aria-expanded={techOpen}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: palette.sub }}
                >
                  {techOpen ? (
                    <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
                  ) : (
                    <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
                  )}
                  <span>Technical details</span>
                </button>
              )}
            </div>
          )}

          {techOpen && technical && (
            <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-2)]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wider opacity-75">
                  Diagnostic log
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium hover:bg-[var(--neutral-tint)]"
                >
                  <Copy className="h-3 w-3" strokeWidth={1.5} />
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="ct-mono-box max-h-36 whitespace-pre-wrap text-[11px]">
                {technical}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AiNotice({
  error,
  onRetry,
  onOpenSettings,
  onDark = false,
  className = '',
}: {
  error: AiError;
  onRetry?: () => void;
  onOpenSettings?: () => void;
  onDark?: boolean;
  className?: string;
}) {
  const variant: 'warning' | 'error' =
    error.kind === 'quota' || error.kind === 'auth' ? 'warning' : 'error';

  let actionLabel: string | undefined;
  let onAction: (() => void) | undefined;

  if ((error.kind === 'auth' || error.kind === 'model') && onOpenSettings) {
    actionLabel = 'Open settings';
    onAction = onOpenSettings;
  } else if ((error.kind === 'network' || error.kind === 'timeout') && onRetry) {
    actionLabel = 'Try again';
    onAction = onRetry;
  } else if (onOpenSettings && error.kind === 'quota') {
    actionLabel = 'Open settings';
    onAction = onOpenSettings;
  }

  return (
    <InlineNotice
      variant={variant}
      message={error.userMessage}
      actionLabel={actionLabel}
      onAction={onAction}
      technical={error.technical}
      onDark={onDark}
      className={className}
    />
  );
}

interface ErrorBoundaryProps {
  resetKey?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  technical: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, technical: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const technical =
      error instanceof Error
        ? `${error.name}: ${error.message}\n${error.stack ?? ''}`
        : String(error ?? 'Unknown render error');
    return { hasError: true, technical };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, technical: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-[760px] px-4 py-14 sm:px-6">
          <div className="ct-card p-7 space-y-5">
            <div className="space-y-2">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--risk-text)]">
                View recovery
              </p>
              <h2 className="font-display text-2xl font-bold text-[var(--text)]">
                Something went wrong on this page. Your data is safe.
              </h2>
              <p className="text-sm text-[var(--text-2)]">
                Your changes and audit history are saved locally. Reload the page to continue.
              </p>
            </div>

            <InlineNotice
              variant="error"
              message="A display error interrupted this view."
              technical={this.state.technical}
            />

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ct-btn-primary"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2} />
              <span>Reload page</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
