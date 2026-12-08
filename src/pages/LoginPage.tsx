import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Coins,
  Eye,
  EyeOff,
  Moon,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Sun,
  Wrench,
} from 'lucide-react';
import {
  DEMO_PASSWORD,
  DEMO_USERS,
  findDemoUserByEmail,
  getDemoUserByRole,
} from '../lib/roles';
import { useTheme } from '../lib/theme';
import { BrandLogo } from '../components/BrandLogo';
import { AiThinkingDots, HeroHeadline, InlineNotice } from '../components/ui';
import type { DemoUser, WorkspaceRole } from '../types';

const ROLE_ICONS: Record<WorkspaceRole, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  Planner: CalendarClock,
  Engineer: Wrench,
  Buyer: ShoppingCart,
  'Supply Chain Manager': ShieldAlert,
  Finance: Coins,
  Quality: ShieldCheck,
  Admin: Settings2,
};

function PartCutoverIllustration() {
  const [phase, setPhase] = useState<'old' | 'new'>('old');

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhase((p) => (p === 'old' ? 'new' : 'old'));
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="ct-hero-card p-5">
      <div className="mb-3 flex items-center justify-between text-[11px] font-mono text-[var(--hero-text-2)]">
        <span>CUTOVER SIMULATION · ASSEMBLY X</span>
        <span className="font-semibold text-[var(--accent-text)]">16 DEC OPTIMAL</span>
      </div>

      <svg
        viewBox="0 0 380 148"
        className="w-full h-auto"
        role="img"
        aria-label="Illustration of part SCREW-A101 transitioning safely to SCREW-A102 along a timeline"
      >
        <defs>
          <linearGradient id="loginTimelineGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--chart-old)" />
            <stop offset="52%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--chart-new)" />
          </linearGradient>
        </defs>

        {/* Timeline Track */}
        <line
          x1="28"
          y1="104"
          x2="352"
          y2="104"
          stroke="var(--border-strong)"
          strokeOpacity={0.35}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <motion.line
          x1="28"
          y1="104"
          x2="352"
          y2="104"
          stroke="url(#loginTimelineGrad)"
          strokeWidth="4"
          strokeLinecap="round"
          initial={{ pathLength: 0.15 }}
          animate={{ pathLength: phase === 'old' ? 0.48 : 1 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />

        {/* Timeline Milestones */}
        <circle cx="48" cy="104" r="5" fill="var(--chart-old)" />
        <text
          x="48"
          y="126"
          textAnchor="middle"
          fill="var(--hero-text-2)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          A101 STOCK
        </text>

        {/* Center Shield Mark pulsing once */}
        <motion.g
          initial={{ scale: 0.9 }}
          animate={{ scale: [0.92, 1.12, 1] }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '190px 104px' }}
        >
          <circle
            cx="190"
            cy="104"
            r="14"
            fill="var(--surface-raised)"
            stroke="var(--accent)"
            strokeWidth="2"
          />
          <path
            d="M190 95.5L183.5 98.2V103.5C183.5 107.6 186.3 111.2 190 112.2C193.7 111.2 196.5 107.6 196.5 103.5V98.2L190 95.5Z"
            fill="var(--accent)"
          />
        </motion.g>
        <text
          x="190"
          y="132"
          textAnchor="middle"
          fill="var(--accent-text)"
          fontSize="10"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          SAFE CUTOVER
        </text>

        <circle cx="332" cy="104" r="5" fill="var(--success)" />
        <text
          x="332"
          y="126"
          textAnchor="middle"
          fill="var(--success-text)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          A102 READY
        </text>

        {/* Morphing Part Capsule travelling across timeline */}
        <motion.g
          initial={false}
          animate={{
            x: phase === 'old' ? 40 : 226,
          }}
          transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
        >
          <motion.rect
            x="0"
            y="22"
            width="114"
            height="48"
            rx={phase === 'old' ? 8 : 16}
            fill="var(--surface-raised)"
            stroke={phase === 'old' ? 'var(--accent)' : 'var(--success)'}
            strokeWidth="1.75"
            transition={{ duration: 0.45 }}
          />
          <motion.circle
            cx="24"
            cy="46"
            r={phase === 'old' ? 7 : 8}
            fill="none"
            stroke={phase === 'old' ? 'var(--accent-text)' : 'var(--success-text)'}
            strokeWidth="2"
          />
          <motion.path
            d={phase === 'old' ? 'M20 46H28' : 'M20 46H28 M24 42V50'}
            stroke={phase === 'old' ? 'var(--accent-text)' : 'var(--success-text)'}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <text
            x="40"
            y="43"
            fill="var(--text)"
            fontSize="11"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {phase === 'old' ? 'SCREW-A101' : 'SCREW-A102'}
          </text>
          <text
            x="40"
            y="57"
            fill={phase === 'old' ? 'var(--text-2)' : 'var(--success-text)'}
            fontSize="9.5"
            fontFamily="Inter Tight, sans-serif"
          >
            {phase === 'old' ? 'Draining 1,400 u' : '0 shortages · Ready'}
          </text>
        </motion.g>
      </svg>
    </div>
  );
}

export function LoginPage({
  onLogin,
  initialNotice,
}: {
  onLogin: (role: WorkspaceRole, rememberMe: boolean) => void;
  initialNotice?: string | null;
}) {
  const { theme, toggleTheme } = useTheme();
  const [selectedRole, setSelectedRole] = useState<WorkspaceRole>('Planner');
  const [email, setEmail] = useState(DEMO_USERS[0].email);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [demoAccountsOpen, setDemoAccountsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [curtainActive, setCurtainActive] = useState(false);

  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeDemoUser: DemoUser = getDemoUserByRole(selectedRole);
  const matchedEmailUser = findDemoUserByEmail(email);

  const handleSelectRoleCard = (user: DemoUser) => {
    setSelectedRole(user.role);
    setEmail(user.email);
    setPassword(DEMO_PASSWORD);
    setErrorMessage(null);
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const cols = 2;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % DEMO_USERS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + DEMO_USERS.length) % DEMO_USERS.length;
    else if (e.key === 'ArrowDown') nextIdx = (idx + cols) % DEMO_USERS.length;
    else if (e.key === 'ArrowUp') nextIdx = (idx - cols + DEMO_USERS.length) % DEMO_USERS.length;

    if (nextIdx !== null) {
      e.preventDefault();
      const target = DEMO_USERS[nextIdx];
      handleSelectRoleCard(target);
      cardRefs.current[nextIdx]?.focus();
    }
  };

  const triggerError = (msg: string) => {
    setErrorMessage(msg);
    setShakeTick((t) => t + 1);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || curtainActive) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      triggerError('Enter one of the demo emails or pick a role card below.');
      return;
    }

    const user = findDemoUserByEmail(cleanEmail);
    if (!user) {
      triggerError('That email is not in the demo workspace. Open "Demo accounts" below to see valid emails.');
      return;
    }

    if (password !== DEMO_PASSWORD) {
      triggerError('Incorrect password. All demo accounts use password "demo123".');
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onLogin(user.role, rememberMe);
      return;
    }

    window.setTimeout(() => {
      setCurtainActive(true);
      window.setTimeout(() => {
        onLogin(user.role, rememberMe);
      }, 390);
    }, 180);
  };

  const primaryButtonTitle = matchedEmailUser
    ? matchedEmailUser.title
    : activeDemoUser.title;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 relative">
      {/* Theme Toggle floating top-right */}
      <div className="fixed right-4 top-4 z-30">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)] shadow-sm transition-colors hover:border-[var(--border-strong)]"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          ) : (
            <Moon className="h-4 w-4 text-[var(--text)]" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {/* Curtain Wipe on Successful Sign-In */}
      <AnimatePresence>
        {curtainActive && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: '0%' }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--hero-bg)] text-[var(--hero-text)]"
            style={{ backgroundImage: 'var(--bg-gradient)' }}
            aria-hidden="true"
          >
            <div className="flex items-center gap-3">
              <BrandLogo
                size={28}
                wordmarkClassName="font-display text-2xl font-bold tracking-tight text-[var(--hero-text)]"
              />
              <span className="font-display text-xl font-normal text-[var(--hero-text-2)]">
                · Opening {primaryButtonTitle} workspace
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Left Panel: Editorial Hero Brand + Animated SVG Illustration */}
      <aside className="ct-hero-band border-b lg:border-b-0 lg:border-r border-[var(--hero-border)] lg:col-span-5 flex flex-col justify-between p-8 sm:p-12">
        <div className="ct-hero-silk" aria-hidden="true">
          <svg viewBox="0 0 800 800" preserveAspectRatio="none" className="h-full w-full opacity-55 blur-2xl">
            <defs>
              <linearGradient id="csLoginSilk" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--orange)" stopOpacity="0.34" />
                <stop offset="55%" stopColor="var(--terracotta)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--burnt)" stopOpacity="0.18" />
              </linearGradient>
            </defs>
            <path
              d="M-60,520 C160,360 320,620 560,420 C700,300 790,460 880,320 L880,860 L-60,860 Z"
              fill="url(#csLoginSilk)"
            />
          </svg>
        </div>
        <div className="ct-hero-cobalt-backdrop" aria-hidden="true" />
        <div className="ct-hero-grid" aria-hidden="true" />
        <div className="ct-hero-noise" aria-hidden="true" />

        <div className="relative z-10 space-y-6">
          <motion.div
            initial={{ opacity: 0.92 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
          >
            <BrandLogo
              size={28}
              wordmarkClassName="font-display text-2xl font-bold tracking-tight text-[var(--hero-text)]"
            />
          </motion.div>

          <div className="space-y-3 pt-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              Engineering change control tower
            </p>
            <HeroHeadline
              text="Make every engineering change safe, on time and explainable"
              emphasizeWord="safe,"
              secondaryWords={['engineering', 'change']}
              className="text-3xl sm:text-4xl"
            />
            <p className="text-sm leading-relaxed text-[var(--hero-text-2)]">
              Day-by-day inventory math decides the cutover date. Role-based workflows hand each step cleanly from Engineering to Planning, Procurement, Quality, Finance, and Supply Chain sign-off.
            </p>
          </div>
        </div>

        <div className="relative z-10 my-8">
          <PartCutoverIllustration />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hero-border)] pt-5 text-xs text-[var(--hero-text-3)]">
          <span>Deterministic engine · Four-eyes sign-off</span>
          <span className="font-mono">EC-2026-001..003 loaded</span>
        </div>
      </aside>

      {/* Right Panel: Sign-In Card */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <motion.div
          key={shakeTick}
          animate={
            shakeTick > 0
              ? { x: [0, -9, 9, -6, 6, -3, 3, 0] }
              : { opacity: 1, y: 0 }
          }
          initial={shakeTick === 0 ? { opacity: 0, y: 12 } : false}
          transition={{ duration: shakeTick > 0 ? 0.36 : 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="ct-card w-full max-w-[660px] p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-bold text-[var(--text)] sm:text-3xl">
              Sign in to your workspace
            </h2>
            <p className="text-sm text-[var(--text-2)]">
              Demo sign-in. A real deployment connects to your company&apos;s single sign-on.
            </p>
          </div>

          {initialNotice && (
            <InlineNotice variant="warning" message={initialNotice} />
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* Option A: Email + Password Fields */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--text-2)]">
                  Work email
                </span>
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => {
                    const next = e.target.value;
                    setEmail(next);
                    const matched = findDemoUserByEmail(next);
                    if (matched) setSelectedRole(matched.role);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="planner@demo.changeshield.app"
                  className="h-11 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--text-2)]">
                  Password
                </span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Enter password"
                    className="h-11 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] pl-3.5 pr-10 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-3)] hover:text-[var(--text)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
              </label>
            </div>

            {errorMessage && (
              <InlineNotice variant="error" message={errorMessage} />
            )}

            {/* Option B: Continue As Role Cards */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-2)]">
                  Continue as
                </span>
                <span className="text-[11px] text-[var(--text-3)]">
                  Use arrow keys or click a card
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Select workspace role"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                {DEMO_USERS.map((user, idx) => {
                  const Icon = ROLE_ICONS[user.role];
                  const isSelected = selectedRole === user.role;
                  return (
                    <motion.button
                      key={user.role}
                      ref={(el) => {
                        cardRefs.current[idx] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectRoleCard(user)}
                      onKeyDown={(e) => handleCardKeyDown(e, idx)}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        scale: isSelected ? 1.02 : 1,
                      }}
                      transition={{
                        opacity: { duration: 0.22, delay: idx * 0.04 },
                        y: { duration: 0.22, delay: idx * 0.04 },
                        scale: { duration: 0.16 },
                      }}
                      className={`group text-left rounded-[10px] border p-3.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-tint)] shadow-sm'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-raised)]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--neutral-tint)] text-[var(--text-2)]'
                          }`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[var(--text)] truncate">
                              {user.role}
                            </span>
                            <span className="font-mono text-[10px] font-semibold text-[var(--text-3)] shrink-0">
                              {user.avatar}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[var(--text-2)] truncate">
                            {user.name}, {user.title}
                          </p>
                          <p className="mt-1 text-[11px] leading-snug text-[var(--text-3)] line-clamp-2">
                            {user.summary}
                          </p>
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Remember me & Primary Submit CTA */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-2)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <span>Remember me on this device</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="ct-btn-primary min-w-[230px]"
              >
                {submitting ? (
                  <AiThinkingDots label="Signing in" />
                ) : (
                  <>
                    <span>Continue as {primaryButtonTitle}</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Collapsed Demo Accounts Helper */}
          <div className="border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={() => setDemoAccountsOpen((o) => !o)}
              aria-expanded={demoAccountsOpen}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
            >
              {demoAccountsOpen ? (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>Demo accounts (password: {DEMO_PASSWORD})</span>
            </button>

            <AnimatePresence initial={false}>
              {demoAccountsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {DEMO_USERS.map((u) => (
                        <button
                          key={u.email}
                          type="button"
                          onClick={() => handleSelectRoleCard(u)}
                          className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-[var(--surface)]"
                        >
                          <span className="font-mono text-[11px] text-[var(--text)] truncate">
                            {u.email}
                          </span>
                          <span className="text-[11px] text-[var(--text-3)] shrink-0">
                            {u.role}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
