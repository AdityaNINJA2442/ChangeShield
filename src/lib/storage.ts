import { SEED_DATA } from '../data/seed';
import { normalizeDataset } from '../engine/normalize';
import { getDemoUserByRole, normalizeRole } from './roles';
import {
  buildSeededNotifications,
  buildSeededTasks,
  buildSequentialApprovals,
} from './workflow';
import type {
  AppNotification,
  AuditEntry,
  PinnedScenario,
  UploadedMendeleyBomMeta,
  UserRole,
  UserSession,
  VendorDelayStat,
  WorkflowTask,
  WorkspaceDataset,
  WorkspaceRole,
} from '../types';

const WORKSPACE_KEY = 'changeshield_workspace_v2';
const LEGACY_WORKSPACE_KEY = 'changeshield_workspace_v1';
const SESSION_KEY = 'changeshield_session_v1';

export interface PersistedWorkspace {
  version: number;
  dataset: WorkspaceDataset;
  auditLog: AuditEntry[];
  pinnedScenarios: PinnedScenario[];
  selectedChangeId: string;
  activeRole: WorkspaceRole;
  tourCompleted: boolean;
  tasks: WorkflowTask[];
  notifications: AppNotification[];
  confirmedPoIds: string[];
  isCustomData?: boolean;
  uploadedMendeleyBom?: UploadedMendeleyBomMeta | null;
  uploadedSupplierDelayStats?: VendorDelayStat[] | null;
}

export const INITIAL_AUDIT_LOG: AuditEntry[] = [
  {
    id: 'AUD-001',
    timestamp: '2026-12-03T08:00:00Z',
    changeId: 'EC-2026-001',
    actor: 'Devika Sen',
    role: 'Admin',
    category: 'data',
    action: 'Loaded ECM/ERP baseline snapshot',
    outcome: '54 records normalized & validated (Quality Score 100/100)',
  },
  {
    id: 'AUD-002',
    timestamp: '2026-12-01T14:20:00Z',
    changeId: 'EC-2026-001',
    actor: 'Vikram Mehta',
    role: 'Engineer',
    category: 'task',
    action: 'Confirmed change details & date window',
    beforeState: 'To do',
    afterState: 'Done',
    outcome: 'Handed to Planner (Priya Nair)',
    reason: 'Spec & -3d to +14d window confirmed for Assembly X.',
  },
  {
    id: 'AUD-003',
    timestamp: '2026-12-02T16:40:00Z',
    changeId: 'EC-2026-003',
    actor: 'Priya Nair',
    role: 'Planner',
    category: 'decision',
    action: 'Proposed use-up cutover plan for approval',
    beforeState: 'Under Analysis',
    afterState: 'Awaiting Approval',
    outcome: 'Routed to Buyer & Finance chain',
    reason: 'Use-up cutover eliminates stranded gasket stock with zero line disruption.',
  },
  {
    id: 'AUD-004',
    timestamp: '2026-12-03T07:30:00Z',
    changeId: 'EC-2026-003',
    actor: 'Rohan Kapoor',
    role: 'Buyer',
    category: 'task',
    action: 'Confirmed PO-7201 free cancellation & Kovai lead time',
    beforeState: 'To do',
    afterState: 'Done',
    outcome: 'Handed to Finance (Meera Joshi)',
    reason: 'Supplier confirmed 0% cancellation fee and 10d GSKT-B45 delivery.',
  },
];

function upgradeChangesForWorkflow(ds: WorkspaceDataset): WorkspaceDataset {
  return {
    ...ds,
    changes: ds.changes.map((c) => {
      if (c.id === 'EC-2026-003') {
        return {
          ...c,
          proposedByRole: c.proposedByRole ?? 'Planner',
          proposedByActor: c.proposedByActor ?? 'Priya Nair',
          approvals: [
            {
              role: 'Planner',
              status: 'Approved',
              actor: 'Priya Nair',
              timestamp: '2026-12-02T16:40:00Z',
              reason: 'Use-up cutover eliminates stranded gasket stock with zero line disruption.',
            },
            {
              role: 'Engineer',
              status: 'Approved',
              actor: 'Vikram Mehta',
              timestamp: '2026-12-01T11:10:00Z',
              reason: 'Use-up transition up to Dec 24 approved from engineering.',
            },
            {
              role: 'Buyer',
              status: 'Approved',
              actor: 'Rohan Kapoor',
              timestamp: '2026-12-03T07:30:00Z',
              reason: 'PO-7201 free cancel and 10d Kovai lead time confirmed.',
            },
            {
              role: 'Quality',
              status: 'Approved',
              actor: 'Auto-waived',
              reason: 'Non-mandatory change',
            },
            { role: 'Finance', status: 'Pending' },
            { role: 'Supply Chain Manager', status: 'Pending' },
          ],
        };
      }
      return {
        ...c,
        proposedByRole:
          c.proposedByRole ?? (c.status === 'Awaiting Approval' ? 'Planner' : undefined),
        approvals: buildSequentialApprovals(c),
      };
    }),
  };
}

export function getDefaultWorkspace(): PersistedWorkspace {
  const normalized = normalizeDataset(structuredClone(SEED_DATA));
  return {
    version: 2,
    dataset: upgradeChangesForWorkflow(normalized),
    auditLog: structuredClone(INITIAL_AUDIT_LOG),
    pinnedScenarios: [],
    selectedChangeId: 'EC-2026-001',
    activeRole: 'Planner',
    tourCompleted: false,
    tasks: buildSeededTasks(),
    notifications: buildSeededNotifications(),
    confirmedPoIds: ['PO-7201'],
    isCustomData: false,
    uploadedMendeleyBom: null,
    uploadedSupplierDelayStats: null,
  };
}

export function loadWorkspace(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY) ?? localStorage.getItem(LEGACY_WORKSPACE_KEY);
    if (!raw) return getDefaultWorkspace();
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    if (!parsed.dataset?.changes?.length) {
      return getDefaultWorkspace();
    }
    const defaults = getDefaultWorkspace();
    const dataset = upgradeChangesForWorkflow(normalizeDataset(parsed.dataset));
    return {
      version: 2,
      dataset,
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaults.auditLog,
      pinnedScenarios: Array.isArray(parsed.pinnedScenarios) ? parsed.pinnedScenarios : [],
      selectedChangeId:
        typeof parsed.selectedChangeId === 'string' &&
        dataset.changes.some((c) => c.id === parsed.selectedChangeId)
          ? parsed.selectedChangeId
          : (dataset.changes[0]?.id ?? defaults.selectedChangeId),
      activeRole: normalizeRole(parsed.activeRole as UserRole | undefined),
      tourCompleted: Boolean(parsed.tourCompleted),
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : defaults.tasks,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : defaults.notifications,
      confirmedPoIds: Array.isArray(parsed.confirmedPoIds)
        ? parsed.confirmedPoIds
        : defaults.confirmedPoIds,
      isCustomData: Boolean(parsed.isCustomData),
      uploadedMendeleyBom: parsed.uploadedMendeleyBom ?? null,
      uploadedSupplierDelayStats: Array.isArray(parsed.uploadedSupplierDelayStats)
        ? parsed.uploadedSupplierDelayStats
        : null,
    };
  } catch {
    return getDefaultWorkspace();
  }
}

export function saveWorkspace(ws: PersistedWorkspace): void {
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(ws));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetWorkspace(): PersistedWorkspace {
  const fresh = getDefaultWorkspace();
  saveWorkspace(fresh);
  return fresh;
}

export const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

export function createSessionForRole(
  role: WorkspaceRole,
  rememberMe = true
): UserSession {
  const user = getDemoUserByRole(role);
  return {
    email: user.email,
    name: user.name,
    title: user.title,
    role: user.role,
    avatar: user.avatar,
    rememberMe,
    signedInAt: new Date().toISOString(),
    lastActiveAt: Date.now(),
  };
}

export function loadSession(): UserSession | null {
  try {
    const raw =
      localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSession;
    if (!parsed || !parsed.role || !parsed.email) return null;
    if (
      typeof parsed.lastActiveAt === 'number' &&
      Date.now() - parsed.lastActiveAt > INACTIVITY_TIMEOUT_MS
    ) {
      clearSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: UserSession): void {
  try {
    const serialized = JSON.stringify(session);
    if (session.rememberMe) {
      localStorage.setItem(SESSION_KEY, serialized);
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, serialized);
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function touchSessionActivity(session: UserSession | null): UserSession | null {
  if (!session) return null;
  const updated: UserSession = { ...session, lastActiveAt: Date.now() };
  saveSession(updated);
  return updated;
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}
