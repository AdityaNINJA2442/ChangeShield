import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Bell,
  Check,
  ChevronDown,
  HelpCircle,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  checkAiStatus,
  getAiCooldownUntil,
  getAiSettings,
  normalizeAiError,
  subscribeAiSettings,
  type AiAuditCallback,
  type GeminiStatusInfo,
} from './ai/client';
import { BrandLogo } from './components/BrandLogo';
import { CopilotDrawer } from './components/CopilotDrawer';
import { GuidedTourBanner, TOUR_STEPS } from './components/GuidedTour';
import {
  AssumptionsModal,
  CalculationCheckModal,
  CsvDataModal,
} from './components/MoreModals';
import { ProvenanceCitationModal } from './components/Provenance';
import { SettingsModal } from './components/SettingsModal';
import { StepBar } from './components/StepBar';
import { ErrorBoundary, PageStage, SkeletonScreen, Toast } from './components/ui';
import type { ProvenanceCitationId } from './data/provenance';
import {
  buildBaselineConfig,
  normalizeDataset,
  optimizeChange,
  simulateScenario,
  validateDataset,
} from './engine';
import { SEED_DATA } from './data/seed';
import type { CsvDatasetKey } from './lib/csv';
import { formatTimeClock, formatTimestamp } from './lib/format';
import {
  DEMO_USERS,
  RoleProvider,
  canRole,
  getDemoUserByRole,
  getPermissionDenialReason,
  normalizeRole,
} from './lib/roles';
import {
  INACTIVITY_TIMEOUT_MS,
  clearSession,
  createSessionForRole,
  loadSession,
  loadWorkspace,
  resetWorkspace,
  saveSession,
  saveWorkspace,
  touchSessionActivity,
  type PersistedWorkspace,
} from './lib/storage';
import { ThemeProvider, useTheme } from './lib/theme';
import {
  buildSequentialApprovals,
  checkFourEyesRule,
  completeWorkflowTask,
  generateTasksForChange,
  isChangeSafetyOrMandatory,
  reopenTasksForRevision,
} from './lib/workflow';
import { ApprovalPage } from './pages/ApprovalPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { ImpactPage } from './pages/ImpactPage';
import { LoginPage } from './pages/LoginPage';
import { MyWorkPage } from './pages/MyWorkPage';
import { NewChangePage } from './pages/NewChangePage';
import { RoadmapPage } from './pages/RoadmapPage';
import { ScenarioLabPage } from './pages/ScenarioLabPage';
import { SupplierResiliencePage } from './pages/SupplierResiliencePage';
import type {
  AppNotification,
  AppRouteTab,
  Assumptions,
  AuditEntry,
  BOMLine,
  EngineeringChange,
  PurchaseOrder,
  Recommendation,
  ScenarioConfig,
  UploadedMendeleyBomMeta,
  UserRole,
  UserSession,
  VendorDelayStat,
  WhatIfOverrides,
  WorkspaceRole,
} from './types';

const VALID_TABS: AppRouteTab[] = [
  'mywork',
  'command',
  'intake',
  'impact',
  'lab',
  'suppliers',
  'approval',
  'audit',
  'roadmap',
  'sources',
];

function parseHashRoute(): AppRouteTab | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#\/?/, '').trim() as AppRouteTab;
  return VALID_TABS.includes(raw) ? raw : null;
}

const MAIN_NAV: Array<{ id: AppRouteTab; label: string }> = [
  { id: 'mywork', label: 'My work' },
  { id: 'command', label: 'All changes' },
  { id: 'lab', label: 'Plan' },
  { id: 'suppliers', label: 'Suppliers' },
  { id: 'approval', label: 'Decision' },
];

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}

function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const [workspace, setWorkspace] = useState<PersistedWorkspace>(() => loadWorkspace());
  const [session, setSession] = useState<UserSession | null>(() => loadSession());
  const [intendedRoute, setIntendedRoute] = useState<AppRouteTab | null>(() => {
    const hashTab = parseHashRoute();
    return hashTab;
  });
  const [loginNotice, setLoginNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppRouteTab>(() => parseHashRoute() ?? 'mywork');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeHeaderMenu, setActiveHeaderMenu] = useState<
    'more' | 'change' | 'notif' | 'avatar' | null
  >(null);
  const [menuAnchor, setMenuAnchor] = useState<{
    top: number;
    left?: number;
    right?: number;
  }>({ top: 64, right: 16 });
  const [collapseOverflowNav, setCollapseOverflowNav] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [calcCheckOpen, setCalcCheckOpen] = useState(false);
  const [activeCitationId, setActiveCitationId] = useState<ProvenanceCitationId | null>(null);
  const [toastState, setToastState] = useState<{
    message: string;
    variant: 'success' | 'error';
  } | null>(null);

  const [aiStatus, setAiStatus] = useState<GeminiStatusInfo>(() => ({
    available: false,
    keyPresent: false,
    model: getAiSettings().selectedModel,
  }));
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(() => getAiCooldownUntil());
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);

  const [configsByChange, setConfigsByChange] = useState<Record<string, ScenarioConfig>>({});
  const [whatIfByChange, setWhatIfByChange] = useState<Record<string, WhatIfOverrides | undefined>>({});

  const headerRowRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const changeBtnRef = useRef<HTMLButtonElement>(null);
  const notifBtnRef = useRef<HTMLButtonElement>(null);
  const avatarBtnRef = useRef<HTMLButtonElement>(null);
  const floatingMenuRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastActivityTouchRef = useRef<number>(0);

  const toggleAnchoredMenu = (
    menu: 'more' | 'change' | 'notif' | 'avatar',
    trigger: HTMLElement | null,
    align: 'left' | 'right'
  ) => {
    if (activeHeaderMenu === menu) {
      setActiveHeaderMenu(null);
      return;
    }
    if (trigger && typeof window !== 'undefined') {
      const rect = trigger.getBoundingClientRect();
      if (align === 'left') {
        setMenuAnchor({
          top: Math.round(rect.bottom + 8),
          left: Math.max(12, Math.min(window.innerWidth - 260, Math.round(rect.left))),
        });
      } else {
        setMenuAnchor({
          top: Math.round(rect.bottom + 8),
          right: Math.max(12, Math.round(window.innerWidth - rect.right)),
        });
      }
    }
    setActiveHeaderMenu(menu);
  };

  const showToast = (message: string, variant: 'success' | 'error' = 'success') => {
    setToastState({ message, variant });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  // Keep workspace activeRole synced with signed-in session
  const currentRole: WorkspaceRole = session?.role ?? workspace.activeRole;
  const currentUser = getDemoUserByRole(currentRole);

  // Sync URL hash when authenticated
  useEffect(() => {
    if (!session) return;
    if (typeof window !== 'undefined' && window.location.hash !== `#${activeTab}`) {
      window.history.replaceState(null, '', `#${activeTab}`);
    }
  }, [activeTab, session]);

  // Record intended route if hash changes while signed out
  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute();
      if (!next) return;
      if (!session) {
        setIntendedRoute(next);
      } else {
        setActiveTab(next);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [session]);

  // 30-minute inactivity timeout + interaction touch
  useEffect(() => {
    if (!session) return;

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastActivityTouchRef.current < 15000) return;
      lastActivityTouchRef.current = now;
      setSession((prev) => touchSessionActivity(prev));
    };

    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('scroll', handleActivity, { passive: true });

    const interval = window.setInterval(() => {
      setSession((prev) => {
        if (!prev) return null;
        if (Date.now() - prev.lastActiveAt > INACTIVITY_TIMEOUT_MS) {
          clearSession();
          setLoginNotice('Signed out after 30 minutes of inactivity.');
          showToast('Signed out after 30 minutes of inactivity.', 'error');
          setWorkspace((ws) => ({
            ...ws,
            auditLog: [
              {
                id: `AUD-${String(ws.auditLog.length + 1).padStart(3, '0')}-${Date.now().toString().slice(-4)}`,
                timestamp: new Date().toISOString(),
                changeId: ws.selectedChangeId,
                actor: prev.name,
                role: prev.role,
                category: 'auth',
                action: 'Auto-signed out after 30m inactivity',
                outcome: 'Session expired for security',
              },
              ...ws.auditLog,
            ],
          }));
          return null;
        }
        return prev;
      });
    }, 15000);

    return () => {
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('scroll', handleActivity);
      window.clearInterval(interval);
    };
  }, [session]);

  useEffect(() => {
    void checkAiStatus().then((st) => setAiStatus(st));
    const unsubscribe = subscribeAiSettings(() => {
      const nextSettings = getAiSettings();
      const nextCooldown = getAiCooldownUntil();
      setCooldownUntil(nextCooldown);
      setAiStatus((prev) => ({
        ...prev,
        model: nextSettings.selectedModel,
        available: prev.keyPresent && !nextCooldown,
      }));
    });
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      const normalized = normalizeAiError(event.reason);
      showToast(normalized.userMessage, 'error');
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      unsubscribe();
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  useEffect(() => {
    if (!cooldownUntil) return;
    const msLeft = cooldownUntil - Date.now();
    if (msLeft <= 0) {
      setCooldownUntil(null);
      return;
    }
    const timer = window.setTimeout(() => {
      const next = getAiCooldownUntil();
      setCooldownUntil(next);
      setAiStatus((prev) => ({
        ...prev,
        available: prev.keyPresent && !next,
      }));
    }, Math.min(msLeft + 250, 60000));
    return () => window.clearTimeout(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (floatingMenuRef.current?.contains(target)) return;
      if (moreBtnRef.current?.contains(target)) return;
      if (changeBtnRef.current?.contains(target)) return;
      if (notifBtnRef.current?.contains(target)) return;
      if (avatarBtnRef.current?.contains(target)) return;
      setActiveHeaderMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveHeaderMenu(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const el = headerRowRef.current;
    const measure = () => {
      if (!headerRowRef.current) return;
      const width = headerRowRef.current.clientWidth;
      // Below 1320px Row 1 width, collapse nav items beyond the 4th into More so Row 1 stays uncrowded
      setCollapseOverflowNav(width < 1320);
    };
    measure();
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [session]);

  const aiAvailable = aiStatus.available && !cooldownUntil;
  const aiPill = !aiStatus.keyPresent
    ? { label: 'AI: off (no key)', dot: 'var(--text-3)', text: 'var(--nav-text-muted)' }
    : cooldownUntil
      ? { label: `AI: resting until ${formatTimeClock(cooldownUntil)}`, dot: 'var(--caution)', text: 'var(--nav-text)' }
      : { label: 'AI: ready', dot: 'var(--success)', text: 'var(--nav-text)' };

  const { dataset, auditLog, pinnedScenarios, selectedChangeId, tasks, notifications, confirmedPoIds } =
    workspace;

  const selectedChange = useMemo(
    () => dataset.changes.find((c) => c.id === selectedChangeId) ?? dataset.changes[0],
    [dataset.changes, selectedChangeId]
  );

  const dataQuality = useMemo(() => validateDataset(dataset), [dataset]);

  const optimizationByChange = useMemo(() => {
    const map: Record<string, ReturnType<typeof optimizeChange>> = {};
    for (const ch of dataset.changes) {
      map[ch.id] = optimizeChange(
        dataset,
        ch,
        dataset.assumptions,
        whatIfByChange[ch.id]
      );
    }
    return map;
  }, [dataset, whatIfByChange]);

  const recommendationsMap = useMemo(() => {
    const recs: Record<string, Recommendation> = {};
    for (const [id, res] of Object.entries(optimizationByChange)) {
      recs[id] = res.recommendation;
    }
    return recs;
  }, [optimizationByChange]);

  const activeOpt = optimizationByChange[selectedChange.id];
  const activeRecommendation = activeOpt.recommendation;

  const activeConfig: ScenarioConfig = useMemo(() => {
    const stored = configsByChange[selectedChange.id];
    const overrides = whatIfByChange[selectedChange.id];
    if (stored) {
      return { ...stored, whatIfOverrides: overrides };
    }
    return buildBaselineConfig(selectedChange, overrides);
  }, [configsByChange, selectedChange, whatIfByChange]);

  const activeResult = useMemo(
    () =>
      simulateScenario(
        dataset,
        selectedChange,
        activeConfig,
        dataset.assumptions,
        `${selectedChange.id}-ACTIVE`,
        'Active Lab Scenario'
      ),
    [dataset, selectedChange, activeConfig]
  );

  const roleNotifications = useMemo(
    () => notifications.filter((n) => n.recipientRole === currentRole),
    [notifications, currentRole]
  );
  const unreadNotifCount = roleNotifications.filter((n) => !n.read).length;
  const prevUnreadCountRef = useRef(unreadNotifCount);
  const [bellRingTick, setBellRingTick] = useState(0);

  useEffect(() => {
    if (unreadNotifCount > prevUnreadCountRef.current) {
      setBellRingTick((t) => t + 1);
    }
    prevUnreadCountRef.current = unreadNotifCount;
  }, [unreadNotifCount]);

  const appendAudit = (entry: Omit<AuditEntry, 'id' | 'timestamp'>) => {
    const full: AuditEntry = {
      ...entry,
      id: `AUD-${String(auditLog.length + 1).padStart(3, '0')}-${Date.now().toString().slice(-4)}`,
      timestamp: new Date().toISOString(),
    };
    setWorkspace((prev) => ({
      ...prev,
      auditLog: [full, ...prev.auditLog],
    }));
  };

  const handleLogin = (role: WorkspaceRole, rememberMe: boolean) => {
    const nextSession = createSessionForRole(role, rememberMe);
    saveSession(nextSession);
    setSession(nextSession);
    setLoginNotice(null);
    setWorkspace((prev) => ({
      ...prev,
      activeRole: role,
      auditLog: [
        {
          id: `AUD-${String(prev.auditLog.length + 1).padStart(3, '0')}-${Date.now().toString().slice(-4)}`,
          timestamp: new Date().toISOString(),
          changeId: prev.selectedChangeId,
          actor: nextSession.name,
          role: nextSession.role,
          category: 'auth',
          action: 'Signed in to workspace',
          outcome: `Started ${nextSession.title} session`,
        },
        ...prev.auditLog,
      ],
    }));

    const targetTab = intendedRoute ?? 'mywork';
    setIntendedRoute(null);
    setActiveTab(targetTab);
    showToast(`Signed in as ${nextSession.name} (${nextSession.role})`);
  };

  const handleSignOut = () => {
    if (session) {
      appendAudit({
        changeId: selectedChange.id,
        actor: session.name,
        role: session.role,
        category: 'auth',
        action: 'Signed out of workspace',
        outcome: 'Ended demo session',
      });
    }
    clearSession();
    setSession(null);
    setActiveHeaderMenu(null);
    setCopilotOpen(false);
    setLoginNotice(null);
  };

  const handleSwitchRole = (nextRole: WorkspaceRole) => {
    const nextSession = createSessionForRole(nextRole, session?.rememberMe ?? true);
    saveSession(nextSession);
    setSession(nextSession);
    setActiveHeaderMenu(null);

    setWorkspace((prev) => ({
      ...prev,
      activeRole: nextRole,
      auditLog: [
        {
          id: `AUD-${String(prev.auditLog.length + 1).padStart(3, '0')}-${Date.now().toString().slice(-4)}`,
          timestamp: new Date().toISOString(),
          changeId: prev.selectedChangeId,
          actor: nextSession.name,
          role: nextSession.role,
          category: 'auth',
          action: `Switched active role to ${nextRole}`,
          beforeState: currentRole,
          afterState: nextRole,
          outcome: `Active user is now ${nextSession.name} (${nextSession.title})`,
        },
        ...prev.auditLog,
      ],
    }));

    if (activeTab === 'intake' && !canRole(nextRole, 'create')) {
      setActiveTab('mywork');
    }
    showToast(`Switched to ${nextSession.name} (${nextSession.role})`);
  };

  const handleAiAudit: AiAuditCallback = (meta) => {
    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'ai',
      action: meta.purpose,
      outcome: meta.outcome,
      aiMeta: {
        purpose: meta.purpose,
        success: meta.success,
        groundingPassed: meta.groundingPassed,
        promptSummary: meta.promptSummary,
        fallbackUsed: meta.fallbackUsed,
      },
    });
  };

  const handleSelectChange = (id: string) => {
    setWorkspace((prev) => ({ ...prev, selectedChangeId: id }));
  };

  const handleUpdateConfig = (next: ScenarioConfig) => {
    if (!canRole(currentRole, 'run_scenario')) {
      showToast(getPermissionDenialReason('run_scenario', currentRole), 'error');
      return;
    }
    setConfigsByChange((prev) => ({ ...prev, [selectedChange.id]: next }));
  };

  const handleApplyWhatIf = (overrides: WhatIfOverrides) => {
    if (!canRole(currentRole, 'run_scenario')) {
      showToast(getPermissionDenialReason('run_scenario', currentRole), 'error');
      return;
    }
    setWhatIfByChange((prev) => ({ ...prev, [selectedChange.id]: overrides }));
    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'scenario',
      action: 'Applied What-If stress parameter',
      outcome: overrides.label ?? 'What-If parameters applied',
    });
    showToast(overrides.label ? `Stress test applied: ${overrides.label}` : 'Stress test applied');
  };

  const handleClearWhatIf = () => {
    setWhatIfByChange((prev) => {
      const next = { ...prev };
      delete next[selectedChange.id];
      return next;
    });
    showToast('Stress test cleared');
  };

  const handlePinScenario = (label: string, cfg: ScenarioConfig) => {
    setWorkspace((prev) => ({
      ...prev,
      pinnedScenarios: [
        {
          id: `PIN-${Date.now()}`,
          changeId: selectedChange.id,
          label,
          config: cfg,
          createdAt: new Date().toISOString(),
        },
        ...prev.pinnedScenarios,
      ],
    }));
    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'scenario',
      action: `Pinned scenario "${label}"`,
      outcome: `Cutover ${cfg.effectiveDate}, shortage ${activeResult.totalShortageUnits} u`,
    });
    showToast(`Pinned ${label} for comparison`);
  };

  const handleConfirmPo = (po: PurchaseOrder) => {
    if (!canRole(currentRole, 'confirm_po')) {
      showToast(getPermissionDenialReason('confirm_po', currentRole), 'error');
      return;
    }
    if (confirmedPoIds.includes(po.id)) return;
    setWorkspace((prev) => ({
      ...prev,
      confirmedPoIds: [...prev.confirmedPoIds, po.id],
    }));
    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'decision',
      action: `Confirmed ${po.id} terms with supplier`,
      outcome: `${po.partId} (${po.qty} u) locked with supplier`,
    });
    showToast(`${po.id} confirmed with supplier`);
  };

  const handleUpdateAssumptions = (nextAssumptions: Assumptions) => {
    if (!canRole(currentRole, 'edit_assumptions')) {
      showToast(getPermissionDenialReason('edit_assumptions', currentRole), 'error');
      return;
    }
    setWorkspace((prev) => ({
      ...prev,
      dataset: { ...prev.dataset, assumptions: nextAssumptions },
    }));
    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'data',
      action: 'Updated economic assumptions',
      outcome: `Carrying=${nextAssumptions.carryingCostFactor}, ShortagePenalty=Rs ${nextAssumptions.shortagePenaltyPerUnit}`,
    });
    showToast('Planning assumptions updated');
  };

  const handleImportDatasetRows = (
    key: CsvDatasetKey,
    rows: unknown[],
    replaceMode = true
  ) => {
    if (!canRole(currentRole, 'import_data')) {
      showToast(getPermissionDenialReason('import_data', currentRole), 'error');
      return;
    }
    setIsTransitioning(true);
    setTimeout(() => {
      setWorkspace((prev) => {
        const nextDataset = normalizeDataset({
          ...prev.dataset,
          [key]: rows as never,
        });
        const nextSelected =
          key === 'changes' && nextDataset.changes.length > 0
            ? nextDataset.changes[0].id
            : prev.selectedChangeId;
        const nextTasks =
          key === 'changes'
            ? nextDataset.changes.flatMap((ch) =>
                generateTasksForChange(ch, nextDataset.assumptions.planningDate)
              )
            : prev.tasks;
        return {
          ...prev,
          dataset: nextDataset,
          selectedChangeId: nextSelected,
          tasks: nextTasks,
          isCustomData: replaceMode ? true : prev.isCustomData,
          confirmedPoIds: key === 'purchaseOrders' ? [] : prev.confirmedPoIds,
          pinnedScenarios: key === 'changes' ? [] : prev.pinnedScenarios,
        };
      });
      appendAudit({
        changeId: selectedChange.id,
        actor: currentUser.name,
        role: currentRole,
        category: 'data',
        action: `Imported ${rows.length} CSV rows into ${key}`,
        outcome: 'Dataset normalized and re-validated',
      });
      setIsTransitioning(false);
      showToast(`Imported ${rows.length} rows into ${key}`);
    }, 180);
  };

  const handleReplaceScenarioData = (
    tables: Partial<Record<CsvDatasetKey, unknown[]>>
  ) => {
    if (!canRole(currentRole, 'import_data')) {
      showToast(getPermissionDenialReason('import_data', currentRole), 'error');
      return;
    }
    setIsTransitioning(true);
    setTimeout(() => {
      setWorkspace((prev) => {
        const merged = normalizeDataset({
          ...prev.dataset,
          ...(tables.parts ? { parts: tables.parts as never } : {}),
          ...(tables.products ? { products: tables.products as never } : {}),
          ...(tables.bomLines ? { bomLines: tables.bomLines as never } : {}),
          ...(tables.inventory ? { inventory: tables.inventory as never } : {}),
          ...(tables.demands ? { demands: tables.demands as never } : {}),
          ...(tables.purchaseOrders ? { purchaseOrders: tables.purchaseOrders as never } : {}),
          ...(tables.suppliers ? { suppliers: tables.suppliers as never } : {}),
          ...(tables.supplierParts ? { supplierParts: tables.supplierParts as never } : {}),
          ...(tables.changes ? { changes: tables.changes as never } : {}),
        });
        const nextSelected =
          merged.changes[0]?.id ?? prev.selectedChangeId;
        const nextTasks = tables.changes
          ? merged.changes.flatMap((ch) =>
              generateTasksForChange(ch, merged.assumptions.planningDate)
            )
          : prev.tasks;
        return {
          ...prev,
          dataset: merged,
          selectedChangeId: nextSelected,
          tasks: nextTasks,
          pinnedScenarios: [],
          confirmedPoIds: [],
          isCustomData: true,
        };
      });
      setConfigsByChange({});
      setWhatIfByChange({});
      appendAudit({
        changeId: selectedChange.id,
        actor: currentUser.name,
        role: currentRole,
        category: 'data',
        action: `Replaced illustrative scenario with user CSV bundle (${Object.keys(tables).join(', ')})`,
        outcome: 'Workspace switched to user-supplied CSV data',
      });
      setIsTransitioning(false);
      showToast('Illustrative scenario replaced with your CSV data');
    }, 180);
  };

  const handleUploadMendeleyBom = (
    bomLines: BOMLine[],
    meta: UploadedMendeleyBomMeta
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      dataset: normalizeDataset({
        ...prev.dataset,
        bomLines,
      }),
      uploadedMendeleyBom: meta,
    }));
    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'data',
      action: `Uploaded published multi-level BOM dataset (${meta.fileName})`,
      outcome: `${meta.rowCount} BOM lines loaded for structure test`,
    });
    showToast(`Loaded ${meta.rowCount} BOM lines from ${meta.fileName}`);
  };

  const handleClearMendeleyBom = () => {
    setWorkspace((prev) => ({
      ...prev,
      dataset: normalizeDataset({
        ...prev.dataset,
        bomLines: structuredClone(SEED_DATA.bomLines),
      }),
      uploadedMendeleyBom: null,
    }));
    showToast('Removed uploaded BOM dataset');
  };

  const handleUploadSupplierDelayStats = (stats: VendorDelayStat[] | null) => {
    setWorkspace((prev) => ({
      ...prev,
      uploadedSupplierDelayStats: stats,
    }));
    if (stats) {
      showToast(`Loaded ${stats.length} vendor delay records`);
    } else {
      showToast('Cleared uploaded vendor delay stats');
    }
  };

  const handleCreateChange = (newChange: EngineeringChange) => {
    if (!canRole(currentRole, 'create')) {
      showToast(getPermissionDenialReason('create', currentRole), 'error');
      return;
    }
    const seededTasks = generateTasksForChange(newChange, dataset.assumptions.planningDate);
    const firstNotif: AppNotification = {
      id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientRole: 'Engineer',
      title: `New change awaiting spec check: ${newChange.id}`,
      body: `${currentUser.name} logged ${newChange.oldPartId} → ${newChange.newPartId}. Confirm technical spec & date window.`,
      kind: 'task_assigned',
      changeId: newChange.id,
      targetTab: 'impact',
      createdAt: new Date().toISOString(),
      read: false,
    };

    setWorkspace((prev) => ({
      ...prev,
      dataset: normalizeDataset({
        ...prev.dataset,
        changes: [
          {
            ...newChange,
            approvals: buildSequentialApprovals(newChange),
          },
          ...prev.dataset.changes,
        ],
      }),
      tasks: [...seededTasks, ...prev.tasks],
      notifications: [firstNotif, ...prev.notifications],
      selectedChangeId: newChange.id,
    }));
    appendAudit({
      changeId: newChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'decision',
      action: `Created engineering change ${newChange.id}`,
      afterState: 'Under Analysis',
      outcome: `${newChange.oldPartId} -> ${newChange.newPartId} on ${newChange.targetProductId}`,
    });
    setActiveTab('impact');
    showToast(`${newChange.id} created — handed to Engineer for confirmation`);
  };

  const handleCompleteTask = (taskId: string, note: string) => {
    const result = completeWorkflowTask({
      tasks,
      taskId,
      actorName: currentUser.name,
      note,
    });
    if (!result.completedTask) return;

    setWorkspace((prev) => ({
      ...prev,
      tasks: result.tasks,
      notifications: result.notification
        ? [result.notification, ...prev.notifications]
        : prev.notifications,
    }));

    appendAudit({
      changeId: result.completedTask.changeId,
      actor: currentUser.name,
      role: currentRole,
      category: 'task',
      action: `Completed task: ${result.completedTask.title}`,
      beforeState: 'To do',
      afterState: 'Done',
      outcome: result.unlockedTask
        ? `Handed to ${result.unlockedTask.ownerRole} (${result.unlockedTask.ownerName})`
        : 'All workflow tasks completed',
      reason: note,
    });

    showToast(
      result.unlockedTask
        ? `Handed to ${result.unlockedTask.ownerRole}`
        : 'Task completed'
    );
  };

  const handleProposePlan = (reason: string) => {
    if (!canRole(currentRole, 'propose')) {
      showToast(getPermissionDenialReason('propose', currentRole), 'error');
      return;
    }
    const now = new Date().toISOString();
    const prevStatus = selectedChange.status;

    let updatedApprovals = selectedChange.approvals.map((step) => {
      const sRole = normalizeRole(step.role);
      if (sRole === 'Planner') {
        return {
          ...step,
          role: 'Planner' as UserRole,
          status: 'Approved' as const,
          actor: currentUser.name,
          timestamp: now,
          reason,
        };
      }
      if (step.status === 'RevisionRequested') {
        return { ...step, status: 'Pending' as const };
      }
      return step;
    });

    const engTask = tasks.find(
      (t) => t.changeId === selectedChange.id && t.ownerRole === 'Engineer'
    );
    if (engTask?.status === 'Done') {
      updatedApprovals = updatedApprovals.map((step) =>
        normalizeRole(step.role) === 'Engineer' && step.status === 'Pending'
          ? {
              ...step,
              status: 'Approved' as const,
              actor: engTask.completedBy ?? 'Vikram Mehta',
              timestamp: engTask.completedAt ?? now,
              reason: engTask.completionNote ?? 'Confirmed engineering spec & window',
            }
          : step
      );
    }

    const plannerTask = tasks.find(
      (t) =>
        t.changeId === selectedChange.id &&
        t.ownerRole === 'Planner' &&
        (t.status === 'To do' || t.status === 'In progress')
    );
    let nextTasks = tasks;
    let nextNotifs = notifications;
    if (plannerTask) {
      const taskRes = completeWorkflowTask({
        tasks,
        taskId: plannerTask.id,
        actorName: currentUser.name,
        note: reason,
        nowIso: now,
      });
      nextTasks = taskRes.tasks;
      if (taskRes.notification) {
        nextNotifs = [taskRes.notification, ...nextNotifs];
      }
    }

    const nextPending = updatedApprovals.find((a) => a.status === 'Pending');
    const nextRole = nextPending ? normalizeRole(nextPending.role) : 'Buyer';
    const proposalNotif: AppNotification = {
      id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientRole: nextRole,
      title: `Plan proposed for sign-off: ${selectedChange.id}`,
      body: `${currentUser.name} proposed cutover ${activeResult.config.effectiveDate}. Ready for ${nextRole} review.`,
      kind: 'task_assigned',
      changeId: selectedChange.id,
      targetTab: 'approval',
      createdAt: now,
      read: false,
    };

    setWorkspace((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        changes: prev.dataset.changes.map((c) =>
          c.id === selectedChange.id
            ? {
                ...c,
                status: 'Awaiting Approval',
                proposedByRole: currentRole,
                proposedByActor: currentUser.name,
                approvals: updatedApprovals,
                decisionNote: reason,
              }
            : c
        ),
      },
      tasks: nextTasks,
      notifications: [proposalNotif, ...nextNotifs],
    }));

    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'decision',
      action: 'Proposed cutover plan for approval',
      beforeState: prevStatus,
      afterState: 'Awaiting Approval',
      outcome: `Routed to ${nextRole} (four-eyes approval required)`,
      reason,
    });

    showToast(`Plan proposed — handed to ${nextRole}`);
  };

  const handleDecisionAction = (
    action: 'approve' | 'reject' | 'revise' | 'escalate',
    reason: string,
    targetRevisionRole: WorkspaceRole = 'Planner'
  ) => {
    if (action === 'approve') {
      const fourEyes = checkFourEyesRule(selectedChange, currentRole);
      if (fourEyes.blocked) {
        showToast(fourEyes.reason, 'error');
        return;
      }
      if (!canRole(currentRole, 'approve')) {
        showToast(getPermissionDenialReason('approve', currentRole), 'error');
        return;
      }
    }

    const now = new Date().toISOString();
    const prevStatus = selectedChange.status;
    let nextStatus = prevStatus;
    let nextTasks = tasks;
    const newNotifications: AppNotification[] = [];

    let updatedApprovals = selectedChange.approvals.map((step) => {
      const sRole = normalizeRole(step.role);
      if (action === 'approve' && sRole === currentRole && step.status === 'Pending') {
        return {
          ...step,
          status: 'Approved' as const,
          actor: currentUser.name,
          timestamp: now,
          reason,
        };
      }
      if (action === 'reject' && sRole === currentRole) {
        return {
          ...step,
          status: 'Rejected' as const,
          actor: currentUser.name,
          timestamp: now,
          reason,
        };
      }
      if (action === 'revise' && sRole === currentRole) {
        return {
          ...step,
          status: 'RevisionRequested' as const,
          actor: currentUser.name,
          timestamp: now,
          reason,
        };
      }
      return step;
    });

    if (
      action === 'approve' &&
      currentRole === 'Buyer' &&
      !isChangeSafetyOrMandatory(selectedChange)
    ) {
      updatedApprovals = updatedApprovals.map((step) =>
        normalizeRole(step.role) === 'Quality' && step.status === 'Pending'
          ? {
              ...step,
              status: 'Approved' as const,
              actor: 'Auto-waived',
              reason: 'Non-mandatory change',
            }
          : step
      );
    }

    if (action === 'approve') {
      const roleTask = nextTasks.find(
        (t) =>
          t.changeId === selectedChange.id &&
          t.ownerRole === currentRole &&
          (t.status === 'To do' || t.status === 'In progress')
      );
      if (roleTask) {
        const res = completeWorkflowTask({
          tasks: nextTasks,
          taskId: roleTask.id,
          actorName: currentUser.name,
          note: reason,
          nowIso: now,
        });
        nextTasks = res.tasks;
      }

      const allApproved = updatedApprovals.every((s) => s.status === 'Approved');
      nextStatus = allApproved ? 'Approved' : 'Awaiting Approval';

      const nextPending = updatedApprovals.find((s) => s.status === 'Pending');
      if (allApproved) {
        newNotifications.push({
          id: `NTF-${Date.now()}-AP`,
          recipientRole: 'Planner',
          title: `Plan approved: ${selectedChange.id}`,
          body: `${currentUser.name} gave final sign-off. Ready for ERP dispatch.`,
          kind: 'plan_approved',
          changeId: selectedChange.id,
          targetTab: 'approval',
          createdAt: now,
          read: false,
        });
      } else if (nextPending) {
        const nextRole = normalizeRole(nextPending.role);
        newNotifications.push({
          id: `NTF-${Date.now()}-NX`,
          recipientRole: nextRole,
          title: `Sign-off ready: ${selectedChange.id}`,
          body: `${currentUser.name} (${currentRole}) approved. Next in chain: ${nextRole}.`,
          kind: 'task_assigned',
          changeId: selectedChange.id,
          targetTab: 'approval',
          createdAt: now,
          read: false,
        });
      }
    } else if (action === 'reject') {
      nextStatus = 'Rejected';
      newNotifications.push({
        id: `NTF-${Date.now()}-RJ`,
        recipientRole: 'Planner',
        title: `Plan rejected: ${selectedChange.id}`,
        body: `${currentUser.name} (${currentRole}) rejected the plan: ${reason}`,
        kind: 'plan_rejected',
        changeId: selectedChange.id,
        targetTab: 'approval',
        createdAt: now,
        read: false,
      });
    } else if (action === 'revise') {
      nextStatus = 'Under Analysis';
      const reopenRes = reopenTasksForRevision({
        tasks: nextTasks,
        changeId: selectedChange.id,
        targetRole: targetRevisionRole,
        requestedByRole: currentRole,
      });
      nextTasks = reopenRes.tasks;

      const order: WorkspaceRole[] = [
        'Planner',
        'Engineer',
        'Buyer',
        'Quality',
        'Finance',
        'Supply Chain Manager',
      ];
      const targetIdx = Math.max(0, order.indexOf(targetRevisionRole));
      updatedApprovals = updatedApprovals.map((step) => {
        const sRole = normalizeRole(step.role);
        const sIdx = order.indexOf(sRole);
        if (sRole === currentRole) {
          return {
            ...step,
            status: 'RevisionRequested' as const,
            actor: currentUser.name,
            timestamp: now,
            reason,
          };
        }
        if (sIdx >= targetIdx) {
          return { role: sRole, status: 'Pending' as const };
        }
        return step;
      });

      newNotifications.push({
        id: `NTF-${Date.now()}-RV`,
        recipientRole: targetRevisionRole,
        title: `Changes requested on ${selectedChange.id}`,
        body: `${currentUser.name} (${currentRole}) sent ${selectedChange.id} back to ${targetRevisionRole}: ${reason}`,
        kind: 'revision_requested',
        changeId: selectedChange.id,
        targetTab: 'lab',
        createdAt: now,
        read: false,
      });
    } else if (action === 'escalate') {
      nextStatus = 'Escalated';
      newNotifications.push({
        id: `NTF-${Date.now()}-ES`,
        recipientRole: 'Supply Chain Manager',
        title: `Formal escalation logged: ${selectedChange.id}`,
        body: `${currentUser.name} recorded rule-conflict escalation: ${reason}`,
        kind: 'escalation',
        changeId: selectedChange.id,
        targetTab: 'approval',
        createdAt: now,
        read: false,
      });
    }

    setWorkspace((prev) => ({
      ...prev,
      dataset: {
        ...prev.dataset,
        changes: prev.dataset.changes.map((c) =>
          c.id === selectedChange.id
            ? { ...c, status: nextStatus, approvals: updatedApprovals, decisionNote: reason }
            : c
        ),
      },
      tasks: nextTasks,
      notifications: [...newNotifications, ...prev.notifications],
    }));

    appendAudit({
      changeId: selectedChange.id,
      actor: currentUser.name,
      role: currentRole,
      category: 'decision',
      action:
        action === 'revise'
          ? `Requested changes (returned to ${targetRevisionRole})`
          : `Decision action: ${action.toUpperCase()}`,
      beforeState: prevStatus,
      afterState: nextStatus,
      outcome: `Status updated to ${nextStatus}`,
      reason,
    });

    if (nextStatus === 'Approved') {
      showToast('Plan approved and logged');
    } else if (action === 'approve') {
      showToast(`${currentRole} sign-off recorded`);
    } else if (action === 'revise') {
      showToast(`Sent back to ${targetRevisionRole} — earlier confirmations preserved`);
    } else {
      showToast(`Status updated to ${nextStatus}`);
    }
  };

  const handleMarkAllRead = () => {
    setWorkspace((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.recipientRole === currentRole ? { ...n, read: true } : n
      ),
    }));
  };

  const handleClickNotification = (notif: AppNotification) => {
    setWorkspace((prev) => ({
      ...prev,
      selectedChangeId: prev.dataset.changes.some((c) => c.id === notif.changeId)
        ? notif.changeId
        : prev.selectedChangeId,
      notifications: prev.notifications.map((n) =>
        n.id === notif.id ? { ...n, read: true } : n
      ),
    }));
    setActiveTab(notif.targetTab);
    setActiveHeaderMenu(null);
  };

  const handleResetDemo = () => {
    setIsTransitioning(true);
    setTimeout(() => {
      const fresh = resetWorkspace();
      const keptRole = session?.role ?? fresh.activeRole;
      setWorkspace({ ...fresh, activeRole: keptRole });
      setConfigsByChange({});
      setWhatIfByChange({});
      setActiveTab('mywork');
      setTourStep(null);
      setIsTransitioning(false);
      showToast('Demo workspace reset');
    }, 180);
  };

  const startDemoMode = () => {
    const fresh = resetWorkspace();
    const keptRole = session?.role ?? 'Planner';
    setWorkspace({
      ...fresh,
      activeRole: keptRole,
      selectedChangeId: 'EC-2026-001',
      tourCompleted: true,
    });
    setConfigsByChange({
      'EC-2026-001': buildBaselineConfig(
        fresh.dataset.changes.find((c) => c.id === 'EC-2026-001')!
      ),
    });
    setWhatIfByChange({});
    setActiveTab('impact');
    setTourStep(1);
  };

  const handleTourStepChange = (nextIdx: number) => {
    const step = TOUR_STEPS[nextIdx];
    if (!step) return;
    setTourStep(nextIdx);
    setActiveTab(step.tab);
    if (step.changeId) {
      handleSelectChange(step.changeId);
      if (step.effectiveDate) {
        const ch = dataset.changes.find((c) => c.id === step.changeId);
        if (ch) {
          setConfigsByChange((prev) => ({
            ...prev,
            [ch.id]: { ...buildBaselineConfig(ch), effectiveDate: step.effectiveDate! },
          }));
        }
      }
    }
  };

  const showStepBar = ['intake', 'impact', 'lab', 'suppliers', 'approval', 'audit'].includes(
    activeTab
  );

  // Unauthenticated gate -> show animated split-screen LoginPage
  if (!session) {
    return (
      <MotionConfig reducedMotion="user">
        <LoginPage onLogin={handleLogin} initialNotice={loginNotice} />
        <Toast message={toastState?.message ?? null} variant={toastState?.variant} />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <RoleProvider role={currentRole}>
        <div className="min-h-screen text-[var(--text)]">
          {/* Sticky Header: Row 1 (56px App Bar) + Row 2 (48px Step Progress Bar when change open) */}
          <header className="ct-nav-wrapper">
            <div className="ct-nav-shell">
              {/* ROW 1: App bar (height 56px, flex only, zero position: absolute) */}
              <div
                ref={headerRowRef}
                className="mx-auto flex h-14 w-full max-w-[1400px] items-center justify-between gap-4 overflow-hidden px-4 sm:px-6"
              >
                {/* Left + Center-Left: Hamburger (<1100px), Logo + ChangeShield, Main Nav Links + More */}
                <div className="flex min-w-0 items-center gap-6">
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen((o) => !o)}
                      aria-label="Toggle navigation menu"
                      aria-expanded={mobileMenuOpen}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--nav-text-muted)] hover:bg-[var(--neutral-tint)] hover:text-[var(--nav-text)] min-[1100px]:hidden"
                    >
                      {mobileMenuOpen ? (
                        <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
                      ) : (
                        <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('mywork');
                        setMobileMenuOpen(false);
                      }}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <BrandLogo
                        size={22}
                        wordmarkClassName="font-display text-lg font-bold tracking-tight text-[var(--nav-text)]"
                      />
                    </button>
                  </div>

                  <nav
                    aria-label="Primary navigation"
                    className="hidden min-[1100px]:flex min-w-0 items-center gap-6"
                  >
                    {(collapseOverflowNav ? MAIN_NAV.slice(0, 4) : MAIN_NAV).map((item) => {
                      const isActive =
                        activeTab === item.id ||
                        (item.id === 'approval' && activeTab === 'audit');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveTab(item.id)}
                          className={`flex h-14 shrink-0 items-center border-b-2 font-mono text-[11px] uppercase tracking-wider font-medium dark:font-sans dark:text-[13px] dark:normal-case dark:tracking-normal transition-colors whitespace-nowrap ${
                            isActive
                              ? 'border-[var(--nav-active-bar)] text-[var(--nav-text)]'
                              : 'border-transparent text-[var(--nav-text-muted)] hover:text-[var(--nav-text)]'
                          }`}
                        >
                          <span>{item.label}</span>
                        </button>
                      );
                    })}

                    <button
                      ref={moreBtnRef}
                      type="button"
                      onClick={() => toggleAnchoredMenu('more', moreBtnRef.current, 'left')}
                      aria-expanded={activeHeaderMenu === 'more'}
                      aria-haspopup="menu"
                      className={`inline-flex h-14 shrink-0 items-center gap-1 border-b-2 font-mono text-[11px] uppercase tracking-wider font-medium dark:font-sans dark:text-[13px] dark:normal-case dark:tracking-normal transition-colors whitespace-nowrap ${
                        collapseOverflowNav &&
                        (activeTab === 'approval' || activeTab === 'audit')
                          ? 'border-[var(--nav-active-bar)] text-[var(--nav-text)]'
                          : 'border-transparent text-[var(--nav-text-muted)] hover:text-[var(--nav-text)]'
                      }`}
                    >
                      <span>More</span>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    </button>
                  </nav>
                </div>

                {/* Right: Change selector (shortened ID), AI status chip, theme toggle, bell, Help, avatar */}
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    ref={changeBtnRef}
                    type="button"
                    onClick={() => toggleAnchoredMenu('change', changeBtnRef.current, 'right')}
                    aria-haspopup="listbox"
                    aria-expanded={activeHeaderMenu === 'change'}
                    aria-label={`Select active change (${selectedChange.id} — ${selectedChange.title})`}
                    title={`${selectedChange.id} · ${selectedChange.oldPartId} → ${selectedChange.newPartId}`}
                    className="hidden sm:inline-flex h-8 max-w-[132px] items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--nav-surface)] px-2.5 font-mono text-xs text-[var(--nav-text)] hover:border-[var(--accent)] transition-colors shrink-0"
                  >
                    <span className="truncate">{selectedChange.id}</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" strokeWidth={1.75} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    aria-label={`AI settings: ${aiPill.label}`}
                    title={`${aiPill.label} (${aiStatus.model}) — click to open Settings`}
                    className="hidden sm:inline-flex h-8 max-w-[144px] xl:max-w-none items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--nav-surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
                    style={{ color: aiPill.text }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: aiPill.dot }}
                    />
                    <span className="truncate">{aiPill.label}</span>
                  </button>

                  {/* Sun / Moon Theme Toggle */}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                    title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--nav-surface)] text-[var(--nav-text)] hover:border-[var(--accent)] transition-colors"
                  >
                    {theme === 'dark' ? (
                      <Sun className="h-4 w-4" strokeWidth={1.75} />
                    ) : (
                      <Moon className="h-4 w-4" strokeWidth={1.75} />
                    )}
                  </button>

                  {/* Notification Bell */}
                  <button
                    ref={notifBtnRef}
                    type="button"
                    onClick={() => toggleAnchoredMenu('notif', notifBtnRef.current, 'right')}
                    aria-expanded={activeHeaderMenu === 'notif'}
                    aria-label={`Notifications (${unreadNotifCount} unread)`}
                    className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--nav-surface)] px-2 text-[var(--nav-text)] hover:border-[var(--accent)] transition-colors"
                  >
                    <motion.span
                      key={bellRingTick}
                      animate={
                        bellRingTick > 0
                          ? { rotate: [0, -14, 14, -10, 10, 0] }
                          : undefined
                      }
                      transition={{ duration: 0.42 }}
                      className="inline-flex shrink-0"
                    >
                      <Bell className="h-4 w-4" strokeWidth={1.75} />
                    </motion.span>
                    {unreadNotifCount > 0 && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-bold text-[var(--accent-fg)]">
                        {unreadNotifCount}
                      </span>
                    )}
                  </button>

                  {/* Help (text hidden below 1280px, icon only) */}
                  <button
                    type="button"
                    onClick={() => handleTourStepChange(0)}
                    aria-label="Help: Take a 30-second tour"
                    title="Take a 30-second tour"
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[var(--nav-text-muted)] hover:bg-[var(--neutral-tint)] hover:text-[var(--nav-text)] whitespace-nowrap"
                  >
                    <HelpCircle className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
                    <span className="hidden xl:inline">Help</span>
                  </button>

                  {/* Avatar + Role Switcher + Sign Out */}
                  <button
                    ref={avatarBtnRef}
                    type="button"
                    onClick={() => toggleAnchoredMenu('avatar', avatarBtnRef.current, 'right')}
                    aria-expanded={activeHeaderMenu === 'avatar'}
                    aria-label="Account and switch role"
                    className="inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-fg)] border border-transparent hover:bg-[var(--accent-hover)] dark:bg-[var(--surface-raised)] dark:text-[var(--text)] dark:border-[var(--border)] dark:hover:border-[var(--accent)] transition-colors"
                  >
                    <motion.span
                      layoutId="active-role-avatar"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-fg)]/15 font-mono text-[10px] font-bold text-[var(--accent-fg)] dark:bg-[var(--accent-tint)] dark:text-[var(--accent)] shrink-0"
                    >
                      {currentUser.avatar}
                    </motion.span>
                    <span className="hidden xl:inline max-w-[116px] truncate">
                      {currentUser.name}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              {/* ROW 2: Dedicated Step Progress Bar (48px height, centered max-w 760px, only when a change is open) */}
              {showStepBar && (
                <StepBar activeTab={activeTab} onNavigate={setActiveTab} />
              )}

              {/* Mobile / Tablet Hamburger Drawer (< 1100px) */}
              {mobileMenuOpen && (
                <div className="border-t border-[var(--nav-border)] bg-[var(--surface)] px-4 py-3 min-[1100px]:hidden space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {MAIN_NAV.map((item) => {
                      const isActive =
                        activeTab === item.id ||
                        (item.id === 'approval' && activeTab === 'audit');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                            isActive
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                              : 'text-[var(--text-2)] hover:text-[var(--text)]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Mobile-only Change Selector & AI Chip (< 640px) */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2.5 sm:hidden">
                    <select
                      aria-label="Select active change on mobile"
                      value={selectedChange.id}
                      onChange={(e) => {
                        handleSelectChange(e.target.value);
                        setMobileMenuOpen(false);
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--nav-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)]"
                    >
                      {dataset.changes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id} · {c.oldPartId} → {c.newPartId}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(true);
                        setMobileMenuOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--nav-surface)] px-2.5 py-1 text-[11px] font-medium shrink-0"
                      style={{ color: aiPill.text }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: aiPill.dot }}
                      />
                      <span>{aiPill.label}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-2.5 text-xs text-[var(--text-2)]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('sources');
                        setMobileMenuOpen(false);
                      }}
                    >
                      Data &amp; Sources
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAssumptionsOpen(true);
                        setMobileMenuOpen(false);
                      }}
                    >
                      Assumptions
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCsvOpen(true);
                        setMobileMenuOpen(false);
                      }}
                    >
                      Use your own data
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCalcCheckOpen(true);
                        setMobileMenuOpen(false);
                      }}
                    >
                      Calculation check
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('roadmap');
                        setMobileMenuOpen(false);
                      }}
                    >
                      About &amp; roadmap
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(true);
                        setMobileMenuOpen(false);
                      }}
                    >
                      Settings
                    </button>
                  </div>
                </div>
              )}
            </div>
          </header>

          {/* Header Floating Dropdown Portals (rendered outside <header> so zero position:absolute exists inside <header>) */}
          <div ref={floatingMenuRef}>
            {activeHeaderMenu === 'more' && (
              <div
                role="menu"
                style={{ top: menuAnchor.top, left: menuAnchor.left }}
                className="fixed z-50 w-60 max-w-[calc(100vw-24px)] rounded-[10px] border border-[var(--border)] bg-[var(--surface)] py-1.5 text-[var(--text)] shadow-2xl"
              >
                {collapseOverflowNav &&
                  MAIN_NAV.slice(4).map((item) => {
                    const isActive =
                      activeTab === item.id ||
                      (item.id === 'approval' && activeTab === 'audit');
                    return (
                      <React.Fragment key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab(item.id);
                            setActiveHeaderMenu(null);
                          }}
                          className={`flex w-full items-center justify-between px-4 py-2 text-left text-[13px] font-medium hover:bg-[var(--neutral-tint)] ${
                            isActive ? 'text-[var(--accent-text)] font-semibold' : ''
                          }`}
                        >
                          <span>{item.label}</span>
                          {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                        <div className="my-1 border-t border-[var(--border)]" />
                      </React.Fragment>
                    );
                  })}
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    setActiveTab('sources');
                  }}
                  className={`flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-[var(--neutral-tint)] ${
                    activeTab === 'sources' ? 'text-[var(--accent-text)] font-semibold' : ''
                  }`}
                >
                  <span>Data &amp; Sources</span>
                  {activeTab === 'sources' && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    setAssumptionsOpen(true);
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-[var(--neutral-tint)]"
                >
                  <span>Assumptions</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    setCsvOpen(true);
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-[var(--neutral-tint)]"
                >
                  <span>Use your own data</span>
                  <span className="font-mono text-[11px] text-[var(--accent-text)]">
                    {dataQuality.score}/100
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    setCalcCheckOpen(true);
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-[var(--neutral-tint)]"
                >
                  <span>Calculation check</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    setActiveTab('roadmap');
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-[var(--neutral-tint)]"
                >
                  <span>About &amp; roadmap</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] hover:bg-[var(--neutral-tint)]"
                >
                  <span>Settings</span>
                </button>
                <div className="my-1 border-t border-[var(--border)]" />
                <button
                  type="button"
                  onClick={() => {
                    setActiveHeaderMenu(null);
                    handleResetDemo();
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[13px] text-[var(--text-2)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)]"
                >
                  <span>Reset demo data</span>
                </button>
              </div>
            )}

            {activeHeaderMenu === 'change' && (
              <div
                role="listbox"
                aria-label="Engineering changes"
                style={{ top: menuAnchor.top, right: menuAnchor.right }}
                className="fixed z-50 w-80 max-w-[calc(100vw-24px)] overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] py-1.5 text-[var(--text)] shadow-2xl"
              >
                <div className="border-b border-[var(--border)] px-4 py-2 text-[11px] font-mono uppercase tracking-wider text-[var(--text-3)]">
                  Active engineering change
                </div>
                <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
                  {dataset.changes.map((c) => {
                    const isSelected = c.id === selectedChange.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          handleSelectChange(c.id);
                          setActiveHeaderMenu(null);
                        }}
                        className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--neutral-tint)] ${
                          isSelected ? 'bg-[var(--accent-tint)]' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[var(--text)]">
                              {c.id}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-3)]">
                              {c.oldPartId} → {c.newPartId}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-2)] truncate">
                            {c.title}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <AnimatePresence>
              {activeHeaderMenu === 'notif' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  style={{ top: menuAnchor.top, right: menuAnchor.right }}
                  className="fixed z-50 w-80 max-w-[calc(100vw-24px)] overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                    <span className="text-xs font-semibold">Inbox · {currentRole}</span>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-[11px] font-medium text-[var(--accent-text)] hover:underline"
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
                    {roleNotifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-[var(--text-2)]">
                        No notifications for {currentRole} yet.
                      </div>
                    ) : (
                      roleNotifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleClickNotification(n)}
                          className={`block w-full px-4 py-3 text-left transition-colors hover:bg-[var(--neutral-tint)] ${
                            n.read ? 'opacity-65' : 'bg-[var(--accent-tint)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text)]">
                              {n.title}
                            </span>
                            {!n.read && (
                              <span className="mt-1 h-2 w-2 rounded-full bg-[var(--accent)] shrink-0" />
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-2)]">
                            {n.body}
                          </p>
                          <p className="mt-1 font-mono text-[10px] text-[var(--text-3)]">
                            {formatTimestamp(n.createdAt)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {activeHeaderMenu === 'avatar' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  style={{ top: menuAnchor.top, right: menuAnchor.right }}
                  className="fixed z-50 w-72 max-w-[calc(100vw-24px)] overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-2xl"
                >
                  <div className="border-b border-[var(--border)] px-4 py-3">
                    <div className="text-sm font-semibold text-[var(--text)]">
                      {currentUser.name}
                    </div>
                    <div className="text-xs font-medium text-[var(--accent-text)]">
                      {currentUser.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[var(--text-3)] truncate">
                      {currentUser.email}
                    </div>
                  </div>

                  <div className="px-2 py-2">
                    <div className="flex items-center gap-1.5 px-2 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-3)]">
                      <Users className="h-3 w-3" strokeWidth={1.75} />
                      <span>Switch role (keeps {selectedChange.id} open)</span>
                    </div>
                    <div className="space-y-0.5">
                      {DEMO_USERS.map((u) => {
                        const isCurrent = u.role === currentRole;
                        return (
                          <button
                            key={u.role}
                            type="button"
                            onClick={() => handleSwitchRole(u.role)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isCurrent
                                ? 'bg-[var(--accent-tint)] text-[var(--accent-text)] font-semibold'
                                : 'text-[var(--text)] hover:bg-[var(--neutral-tint)]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--neutral-tint)] font-mono text-[10px] shrink-0">
                                {u.avatar}
                              </span>
                              <span className="truncate">
                                {u.name} · {u.role}
                              </span>
                            </div>
                            {isCurrent && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-[var(--border)] p-2">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--risk-text)] hover:bg-[var(--neutral-tint)] transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Sign out</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ROW 3: Calm 30-Second Tour Prompt or Active Inline Tour */}
          {tourStep !== null ? (
            <GuidedTourBanner
              stepIndex={tourStep}
              onStepChange={handleTourStepChange}
              onClose={() => {
                setTourStep(null);
                setWorkspace((prev) => ({ ...prev, tourCompleted: true }));
              }}
            />
          ) : (
            !workspace.tourCompleted && (
              <div className="border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--text)] sm:px-6">
                <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3">
                  <span className="min-w-0 flex-1 truncate text-[var(--text-2)]">
                    New here? Take a quick 30-second tour through the{' '}
                    <span className="font-mono text-[var(--text)]">{selectedChange.oldPartId}</span> →{' '}
                    <span className="font-mono text-[var(--text)]">{selectedChange.newPartId}</span>{' '}
                    decision.
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={startDemoMode}
                      className="font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
                    >
                      Take a 30-second tour
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspace((prev) => ({ ...prev, tourCompleted: true }))}
                      aria-label="Dismiss tour banner"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-3)] hover:bg-[var(--neutral-tint)] hover:text-[var(--text)] shrink-0"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </div>
            )
          )}

          {/* Main Content (Full-Bleed Hero Bands + Centered Overlapping Cards) */}
          <main className="scroll-mt-32">
            {isTransitioning ? (
              <SkeletonScreen />
            ) : (
              <ErrorBoundary resetKey={`${activeTab}-${selectedChange.id}-${currentRole}`}>
                <PageStage stageKey={`${activeTab}-${selectedChange.id}-${currentRole}`}>
                  {activeTab === 'mywork' && (
                    <MyWorkPage
                      dataset={dataset}
                      recommendations={recommendationsMap}
                      tasks={tasks}
                      confirmedPoIds={confirmedPoIds}
                      dataQuality={dataQuality}
                      isCustomData={Boolean(workspace.isCustomData)}
                      onSelectChange={handleSelectChange}
                      onNavigate={setActiveTab}
                      onConfirmPo={handleConfirmPo}
                      onOpenCsvModal={() => setCsvOpen(true)}
                      onOpenAssumptionsModal={() => setAssumptionsOpen(true)}
                      onSwitchRole={handleSwitchRole}
                    />
                  )}
                  {activeTab === 'command' && (
                    <CommandCenterPage
                      dataset={dataset}
                      recommendations={recommendationsMap}
                      activeRole={currentRole}
                      selectedChangeId={selectedChange.id}
                      activeScenario={activeResult}
                      isCustomData={Boolean(workspace.isCustomData)}
                      onSelectChange={handleSelectChange}
                      onNavigate={setActiveTab}
                      onStartDemo={startDemoMode}
                      onOpenCitation={setActiveCitationId}
                      onOpenUseOwnData={() => setCsvOpen(true)}
                    />
                  )}
                  {activeTab === 'intake' && (
                    <NewChangePage
                      dataset={dataset}
                      aiAvailable={aiAvailable}
                      onCreateChange={handleCreateChange}
                      onOpenSettings={() => setSettingsOpen(true)}
                      onAudit={handleAiAudit}
                    />
                  )}
                  {activeTab === 'impact' && (
                    <ImpactPage
                      dataset={dataset}
                      change={selectedChange}
                      scenario={activeResult}
                      confirmedPoIds={confirmedPoIds}
                      isCustomData={Boolean(workspace.isCustomData)}
                      uploadedMendeleyBom={workspace.uploadedMendeleyBom ?? null}
                      onConfirmPo={handleConfirmPo}
                      onNavigate={setActiveTab}
                      onOpenCitation={setActiveCitationId}
                    />
                  )}
                  {activeTab === 'lab' && (
                    <ScenarioLabPage
                      dataset={dataset}
                      change={selectedChange}
                      activeConfig={activeConfig}
                      activeResult={activeResult}
                      recommendation={activeRecommendation}
                      delayCurve={activeOpt.delayCurve}
                      pinnedScenarios={pinnedScenarios}
                      confirmedPoIds={confirmedPoIds}
                      aiAvailable={aiAvailable}
                      isCustomData={Boolean(workspace.isCustomData)}
                      onUpdateConfig={handleUpdateConfig}
                      onApplyWhatIf={handleApplyWhatIf}
                      onClearWhatIf={handleClearWhatIf}
                      onPinScenario={handlePinScenario}
                      onConfirmPo={handleConfirmPo}
                      onNavigate={setActiveTab}
                      onOpenSettings={() => setSettingsOpen(true)}
                      onOpenCitation={setActiveCitationId}
                      onAudit={handleAiAudit}
                    />
                  )}
                  {activeTab === 'suppliers' && (
                    <SupplierResiliencePage
                      dataset={dataset}
                      change={selectedChange}
                      activeConfig={activeConfig}
                      activeResult={activeResult}
                      confirmedPoIds={confirmedPoIds}
                      isCustomData={Boolean(workspace.isCustomData)}
                      onConfirmPo={handleConfirmPo}
                      onUpdateConfig={handleUpdateConfig}
                      onNavigate={setActiveTab}
                      onOpenCitation={setActiveCitationId}
                    />
                  )}
                  {(activeTab === 'approval' || activeTab === 'audit') && (
                    <ApprovalPage
                      dataset={dataset}
                      change={selectedChange}
                      recommendation={activeRecommendation}
                      activeScenario={activeResult}
                      activeRole={currentRole}
                      auditLog={auditLog}
                      tasks={tasks}
                      aiAvailable={aiAvailable}
                      isCustomData={Boolean(workspace.isCustomData)}
                      uploadedMendeleyBom={workspace.uploadedMendeleyBom ?? null}
                      initialSubTab={activeTab === 'audit' ? 'history' : 'decision'}
                      onDecisionAction={handleDecisionAction}
                      onProposePlan={handleProposePlan}
                      onCompleteTask={handleCompleteTask}
                      onOpenSettings={() => setSettingsOpen(true)}
                      onOpenCitation={setActiveCitationId}
                      onAudit={handleAiAudit}
                    />
                  )}
                  {activeTab === 'roadmap' && <RoadmapPage />}
                  {activeTab === 'sources' && (
                    <DataSourcesPage
                      dataset={dataset}
                      isCustomData={Boolean(workspace.isCustomData)}
                      uploadedMendeleyBom={workspace.uploadedMendeleyBom ?? null}
                      uploadedSupplierDelayStats={workspace.uploadedSupplierDelayStats ?? null}
                      onOpenCitation={setActiveCitationId}
                      onOpenUseOwnData={() => setCsvOpen(true)}
                      onOpenCalcCheck={() => setCalcCheckOpen(true)}
                      onUploadMendeleyBom={handleUploadMendeleyBom}
                      onClearMendeleyBom={handleClearMendeleyBom}
                      onUploadSupplierDelayStats={handleUploadSupplierDelayStats}
                      onRestoreDemo={handleResetDemo}
                    />
                  )}
                </PageStage>
              </ErrorBoundary>
            )}
          </main>

          {/* Floating Ask ChangeShield Pill Button */}
          {!copilotOpen && (
            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--ink)] px-4 py-2.5 text-sm font-medium text-[var(--ink-fg)] dark:bg-[var(--surface-raised)] dark:text-[var(--text)] dark:border-[var(--border-strong)] shadow-xl hover:border-[var(--accent)] hover:-translate-y-0.5 transition-all"
            >
              <Sparkles className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
              <span>Ask ChangeShield</span>
            </button>
          )}

          {/* Copilot Slide-Over Drawer */}
          <CopilotDrawer
            open={copilotOpen}
            onClose={() => setCopilotOpen(false)}
            dataset={dataset}
            change={selectedChange}
            activeConfig={activeConfig}
            activeResult={activeResult}
            recommendation={activeRecommendation}
            aiStatus={aiStatus}
            onApplyWhatIfFromCopilot={(overrides) => {
              handleApplyWhatIf(overrides);
              setActiveTab('lab');
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onAudit={handleAiAudit}
          />

          {/* Bottom-Center Confirmation Toast */}
          <Toast message={toastState?.message ?? null} variant={toastState?.variant} />

          {/* More Menu Modals */}
          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            aiStatus={aiStatus}
            onStatusRefreshed={setAiStatus}
          />
          <AssumptionsModal
            open={assumptionsOpen}
            assumptions={dataset.assumptions}
            isCustomData={Boolean(workspace.isCustomData)}
            onOpenCitation={setActiveCitationId}
            onUpdateAssumptions={handleUpdateAssumptions}
            onClose={() => setAssumptionsOpen(false)}
          />
          <CsvDataModal
            open={csvOpen}
            dataset={dataset}
            dataQuality={dataQuality}
            isCustomData={Boolean(workspace.isCustomData)}
            onImportDatasetRows={handleImportDatasetRows}
            onReplaceScenarioData={handleReplaceScenarioData}
            onRestoreDemo={handleResetDemo}
            onClose={() => setCsvOpen(false)}
          />
          <CalculationCheckModal
            open={calcCheckOpen}
            dataset={dataset}
            isCustomData={Boolean(workspace.isCustomData)}
            uploadedMendeleyBom={workspace.uploadedMendeleyBom ?? null}
            onOpenCitation={setActiveCitationId}
            onOpenDataSources={() => setActiveTab('sources')}
            onClose={() => setCalcCheckOpen(false)}
          />
          <ProvenanceCitationModal
            citationId={activeCitationId}
            onClose={() => setActiveCitationId(null)}
            onOpenDataSources={() => setActiveTab('sources')}
          />
        </div>
      </RoleProvider>
    </MotionConfig>
  );
}
