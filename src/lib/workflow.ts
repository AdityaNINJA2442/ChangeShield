import { addDaysISO, diffDaysISO } from './dates';
import { getDemoUserByRole, normalizeRole } from './roles';
import type {
  AppNotification,
  AppRouteTab,
  ApprovalStep,
  EngineeringChange,
  UserRole,
  WorkflowTask,
  WorkspaceRole,
} from '../types';

export function isChangeSafetyOrMandatory(change: EngineeringChange): boolean {
  return (
    change.mandatory ||
    /safety|rohs|compliance|regulatory/i.test(`${change.title} ${change.reason}`)
  );
}

export function buildSequentialApprovals(change: EngineeringChange): ApprovalStep[] {
  const existing = new Map<WorkspaceRole, ApprovalStep>();
  for (const step of change.approvals ?? []) {
    existing.set(normalizeRole(step.role), {
      ...step,
      role: normalizeRole(step.role),
    });
  }

  const requiresQuality = isChangeSafetyOrMandatory(change);
  const rolesOrder: WorkspaceRole[] = [
    'Planner',
    'Engineer',
    'Buyer',
    'Quality',
    'Finance',
    'Supply Chain Manager',
  ];

  return rolesOrder.map((role) => {
    const prev = existing.get(role);
    if (prev) return prev;
    if (role === 'Quality' && !requiresQuality && existing.get('Buyer')?.status === 'Approved') {
      return {
        role: 'Quality',
        status: 'Approved',
        actor: 'Auto-waived',
        reason: 'Non-mandatory change',
      };
    }
    return { role, status: 'Pending' };
  });
}

export function generateTasksForChange(
  change: EngineeringChange,
  planningDate: string
): WorkflowTask[] {
  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(planningDate) ? planningDate : '2026-12-03';
  const requiresQuality = isChangeSafetyOrMandatory(change);

  const specs: Array<{
    stepOrder: number;
    role: WorkspaceRole;
    title: string;
    description: string;
    dueOffsetDays: number;
    targetTab: AppRouteTab;
    optionalWaived?: boolean;
  }> = [
    {
      stepOrder: 1,
      role: 'Engineer',
      title: 'Confirm change details & date window',
      description: `Verify ${change.oldPartId} → ${change.newPartId} technical spec, mandatory flag, and allowed shift window (${change.shiftMinDays}d to +${change.shiftMaxDays}d).`,
      dueOffsetDays: 1,
      targetTab: 'impact',
    },
    {
      stepOrder: 2,
      role: 'Planner',
      title: 'Run impact analysis & propose plan',
      description: `Evaluate daily stock impact and propose the lowest-cost feasible cutover plan for ${change.id}.`,
      dueOffsetDays: 2,
      targetTab: 'lab',
    },
    {
      stepOrder: 3,
      role: 'Buyer',
      title: 'Confirm PO actions & supplier lead times',
      description: `Verify PO cancellation/push-out terms and confirm ${change.newPartId} supplier delivery schedule.`,
      dueOffsetDays: 3,
      targetTab: 'suppliers',
    },
    {
      stepOrder: 4,
      role: 'Quality',
      title: requiresQuality
        ? 'Sign off mandatory safety & compliance'
        : 'Compliance waiver check (non-mandatory)',
      description: requiresQuality
        ? `Verify safety, RoHS/regulatory qualification, and approved supplier status for ${change.newPartId}.`
        : 'Optional compliance check — automatically waived for non-mandatory design improvements.',
      dueOffsetDays: 4,
      targetTab: 'approval',
      optionalWaived: !requiresQuality,
    },
    {
      stepOrder: 5,
      role: 'Finance',
      title: 'Approve cost impact & leftover stock disposal',
      description: `Review net exposure, carrying cost, and disposition recovery before final release.`,
      dueOffsetDays: 4,
      targetTab: 'approval',
    },
    {
      stepOrder: 6,
      role: 'Supply Chain Manager',
      title: 'Final approval & escalation resolution',
      description: `Give final executive release sign-off or resolve rule conflicts for ${change.id}.`,
      dueOffsetDays: 5,
      targetTab: 'approval',
    },
  ];

  return specs.map((spec, idx) => {
    const user = getDemoUserByRole(spec.role);
    const id = `TSK-${change.id}-${spec.stepOrder}`;
    const dependsOnTaskId = idx > 0 ? `TSK-${change.id}-${specs[idx - 1].stepOrder}` : undefined;
    return {
      id,
      changeId: change.id,
      stepOrder: spec.stepOrder,
      title: spec.title,
      description: spec.description,
      ownerRole: spec.role,
      ownerName: user.name,
      dueDate: addDaysISO(baseDate, spec.dueOffsetDays),
      status: idx === 0 ? 'To do' : 'Blocked',
      targetTab: spec.targetTab,
      dependsOnTaskId,
      optionalWaived: spec.optionalWaived,
    };
  });
}

export function buildSeededTasks(): WorkflowTask[] {
  // EC-2026-001: Engineer done -> Planner To do -> Buyer/Finance/SCM Blocked
  const ec1: WorkflowTask[] = [
    {
      id: 'TSK-EC-2026-001-1',
      changeId: 'EC-2026-001',
      stepOrder: 1,
      title: 'Confirm change details & date window',
      description: 'Verified SCREW-A101 → SCREW-A102 spec and -3d to +14d flexibility.',
      ownerRole: 'Engineer',
      ownerName: 'Vikram Mehta',
      dueDate: '2026-12-02',
      status: 'Done',
      targetTab: 'impact',
      completionNote: 'Spec & -3d to +14d window confirmed for Assembly X.',
      completedAt: '2026-12-01T14:20:00Z',
      completedBy: 'Vikram Mehta',
    },
    {
      id: 'TSK-EC-2026-001-2',
      changeId: 'EC-2026-001',
      stepOrder: 2,
      title: 'Run impact analysis & propose plan',
      description: 'Evaluate 8 Dec shortage vs 16 Dec recommended cutover and propose plan.',
      ownerRole: 'Planner',
      ownerName: 'Priya Nair',
      dueDate: '2026-12-04',
      status: 'To do',
      targetTab: 'lab',
      dependsOnTaskId: 'TSK-EC-2026-001-1',
    },
    {
      id: 'TSK-EC-2026-001-3',
      changeId: 'EC-2026-001',
      stepOrder: 3,
      title: 'Confirm PO actions & supplier lead times',
      description: 'Confirm free cancellation of PO-7003 and Kovai Cold-Forging delivery for SCREW-A102.',
      ownerRole: 'Buyer',
      ownerName: 'Rohan Kapoor',
      dueDate: '2026-12-05',
      status: 'Blocked',
      targetTab: 'suppliers',
      dependsOnTaskId: 'TSK-EC-2026-001-2',
    },
    {
      id: 'TSK-EC-2026-001-4',
      changeId: 'EC-2026-001',
      stepOrder: 4,
      title: 'Compliance waiver check (non-mandatory)',
      description: 'Non-mandatory fastener upgrade — automatically waived after Buyer confirmation.',
      ownerRole: 'Quality',
      ownerName: 'Suresh Iyer',
      dueDate: '2026-12-05',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-001-3',
      optionalWaived: true,
    },
    {
      id: 'TSK-EC-2026-001-5',
      changeId: 'EC-2026-001',
      stepOrder: 5,
      title: 'Approve cost impact & leftover stock disposal',
      description: 'Verify zero stranded exposure and modeled net savings on this scenario before release.',
      ownerRole: 'Finance',
      ownerName: 'Meera Joshi',
      dueDate: '2026-12-06',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-001-4',
    },
    {
      id: 'TSK-EC-2026-001-6',
      changeId: 'EC-2026-001',
      stepOrder: 6,
      title: 'Final approval & escalation resolution',
      description: 'Final executive sign-off to release EC-2026-001 to ERP.',
      ownerRole: 'Supply Chain Manager',
      ownerName: 'Ananya Rao',
      dueDate: '2026-12-07',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-001-5',
    },
  ];

  // EC-2026-002: Engineer OVERDUE task (due 2026-12-02 vs planningDate 2026-12-03) + Blocked downstream
  const ec2: WorkflowTask[] = [
    {
      id: 'TSK-EC-2026-002-1',
      changeId: 'EC-2026-002',
      stepOrder: 1,
      title: 'Confirm mandatory date & safety boundary',
      description: 'Mandatory RoHS thermal fuse directive conflicts with VoltGuard 18-day lead time. Confirm date boundary.',
      ownerRole: 'Engineer',
      ownerName: 'Vikram Mehta',
      dueDate: '2026-12-02', // Overdue!
      status: 'To do',
      targetTab: 'impact',
    },
    {
      id: 'TSK-EC-2026-002-2',
      changeId: 'EC-2026-002',
      stepOrder: 2,
      title: 'Run impact analysis & package escalation',
      description: 'Document mandatory conflict rules (R-CON-01 / R-CON-04) and nearest compromise.',
      ownerRole: 'Planner',
      ownerName: 'Priya Nair',
      dueDate: '2026-12-04',
      status: 'Blocked',
      targetTab: 'lab',
      dependsOnTaskId: 'TSK-EC-2026-002-1',
    },
    {
      id: 'TSK-EC-2026-002-3',
      changeId: 'EC-2026-002',
      stepOrder: 3,
      title: 'Check VoltGuard expedite & PO-7101 terms',
      description: 'Confirm whether VoltGuard can pull in FUSE-T205 or if restricted fast-turn supplier needs waiver.',
      ownerRole: 'Buyer',
      ownerName: 'Rohan Kapoor',
      dueDate: '2026-12-04',
      status: 'Blocked',
      targetTab: 'suppliers',
      dependsOnTaskId: 'TSK-EC-2026-002-2',
    },
    {
      id: 'TSK-EC-2026-002-4',
      changeId: 'EC-2026-002',
      stepOrder: 4,
      title: 'Mandatory RoHS safety sign-off',
      description: 'Verify FUSE-T205 RoHS certification and restricted-supplier policy.',
      ownerRole: 'Quality',
      ownerName: 'Suresh Iyer',
      dueDate: '2026-12-05',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-002-3',
      optionalWaived: false,
    },
    {
      id: 'TSK-EC-2026-002-5',
      changeId: 'EC-2026-002',
      stepOrder: 5,
      title: 'Approve shortage & expedite cost impact',
      description: 'Review mandatory switch cost exposure and expedited freight approval.',
      ownerRole: 'Finance',
      ownerName: 'Meera Joshi',
      dueDate: '2026-12-05',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-002-4',
    },
    {
      id: 'TSK-EC-2026-002-6',
      changeId: 'EC-2026-002',
      stepOrder: 6,
      title: 'Resolve mandatory escalation & release',
      description: 'Executive escalation decision on mandatory cutover vs production shortage.',
      ownerRole: 'Supply Chain Manager',
      ownerName: 'Ananya Rao',
      dueDate: '2026-12-06',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-002-5',
    },
  ];

  // EC-2026-003: Engineer, Planner, Buyer Done -> Finance To do -> SCM Blocked
  const ec3: WorkflowTask[] = [
    {
      id: 'TSK-EC-2026-003-1',
      changeId: 'EC-2026-003',
      stepOrder: 1,
      title: 'Confirm change details & use-up window',
      description: 'Verified GSKT-B40 → GSKT-B45 elastomer durability upgrade and Dec 24 max use-up date.',
      ownerRole: 'Engineer',
      ownerName: 'Vikram Mehta',
      dueDate: '2026-12-01',
      status: 'Done',
      targetTab: 'impact',
      completionNote: 'Use-up transition up to Dec 24 approved from engineering.',
      completedAt: '2026-12-01T11:10:00Z',
      completedBy: 'Vikram Mehta',
    },
    {
      id: 'TSK-EC-2026-003-2',
      changeId: 'EC-2026-003',
      stepOrder: 2,
      title: 'Run impact analysis & propose use-up plan',
      description: 'Use-up plan drains GSKT-B40 stock with zero shortages.',
      ownerRole: 'Planner',
      ownerName: 'Priya Nair',
      dueDate: '2026-12-02',
      status: 'Done',
      targetTab: 'lab',
      dependsOnTaskId: 'TSK-EC-2026-003-1',
      completionNote: 'Proposed use-up cutover with PO-7201 cancellation.',
      completedAt: '2026-12-02T16:40:00Z',
      completedBy: 'Priya Nair',
    },
    {
      id: 'TSK-EC-2026-003-3',
      changeId: 'EC-2026-003',
      stepOrder: 3,
      title: 'Confirm PO-7201 cancel & Kovai lead time',
      description: 'Confirmed PO-7201 free cancellation and GSKT-B45 arrival schedule.',
      ownerRole: 'Buyer',
      ownerName: 'Rohan Kapoor',
      dueDate: '2026-12-03',
      status: 'Done',
      targetTab: 'suppliers',
      dependsOnTaskId: 'TSK-EC-2026-003-2',
      completionNote: 'Supplier confirmed PO-7201 cancel at 0% fee and 10d GSKT-B45 lead time.',
      completedAt: '2026-12-03T07:30:00Z',
      completedBy: 'Rohan Kapoor',
    },
    {
      id: 'TSK-EC-2026-003-4',
      changeId: 'EC-2026-003',
      stepOrder: 4,
      title: 'Compliance waiver check (non-mandatory)',
      description: 'Non-mandatory seal durability upgrade — compliance waiver recorded.',
      ownerRole: 'Quality',
      ownerName: 'Suresh Iyer',
      dueDate: '2026-12-03',
      status: 'Done',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-003-3',
      optionalWaived: true,
      completionNote: 'Auto-waived for non-mandatory elastomer revision.',
      completedAt: '2026-12-03T07:31:00Z',
      completedBy: 'System Workflow',
    },
    {
      id: 'TSK-EC-2026-003-5',
      changeId: 'EC-2026-003',
      stepOrder: 5,
      title: 'Approve cost impact & leftover stock disposal',
      description: 'Review modeled use-up scenario impact and leftover GSKT-B40 recovery plan.',
      ownerRole: 'Finance',
      ownerName: 'Meera Joshi',
      dueDate: '2026-12-04',
      status: 'To do',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-003-4',
    },
    {
      id: 'TSK-EC-2026-003-6',
      changeId: 'EC-2026-003',
      stepOrder: 6,
      title: 'Final approval & release',
      description: 'Final executive sign-off after Finance cost approval.',
      ownerRole: 'Supply Chain Manager',
      ownerName: 'Ananya Rao',
      dueDate: '2026-12-05',
      status: 'Blocked',
      targetTab: 'approval',
      dependsOnTaskId: 'TSK-EC-2026-003-5',
    },
  ];

  return [...ec1, ...ec2, ...ec3];
}

export function buildSeededNotifications(): AppNotification[] {
  return [
    {
      id: 'NTF-001',
      recipientRole: 'Planner',
      title: 'Task ready: EC-2026-001',
      body: 'Vikram Mehta confirmed the -3d to +14d date window. Ready for your impact analysis.',
      kind: 'task_assigned',
      changeId: 'EC-2026-001',
      targetTab: 'lab',
      createdAt: '2026-12-01T14:21:00Z',
      read: false,
    },
    {
      id: 'NTF-002',
      recipientRole: 'Engineer',
      title: 'Overdue check: EC-2026-002',
      body: 'Mandatory RoHS thermal fuse change needs your date boundary confirmation (due 2 Dec).',
      kind: 'escalation',
      changeId: 'EC-2026-002',
      targetTab: 'impact',
      createdAt: '2026-12-03T06:00:00Z',
      read: false,
    },
    {
      id: 'NTF-003',
      recipientRole: 'Buyer',
      title: 'PO action needed across open changes',
      body: 'PO-7003 (free cancel) and PO-7101 (VoltGuard lead time) need supplier review.',
      kind: 'task_assigned',
      changeId: 'EC-2026-001',
      targetTab: 'suppliers',
      createdAt: '2026-12-03T06:15:00Z',
      read: false,
    },
    {
      id: 'NTF-004',
      recipientRole: 'Finance',
      title: 'Cost approval ready: EC-2026-003',
      body: 'Rohan Kapoor confirmed PO-7201 cancellation. Ready for Finance cost & disposal sign-off.',
      kind: 'task_assigned',
      changeId: 'EC-2026-003',
      targetTab: 'approval',
      createdAt: '2026-12-03T07:32:00Z',
      read: false,
    },
    {
      id: 'NTF-005',
      recipientRole: 'Quality',
      title: 'Mandatory safety change flagged: EC-2026-002',
      body: 'FUSE-T200 → FUSE-T205 RoHS compliance directive awaits mandatory qualification review.',
      kind: 'escalation',
      changeId: 'EC-2026-002',
      targetTab: 'approval',
      createdAt: '2026-12-02T11:35:00Z',
      read: false,
    },
    {
      id: 'NTF-006',
      recipientRole: 'Supply Chain Manager',
      title: 'Rule conflict detected: EC-2026-002',
      body: 'Mandatory 7 Dec cutover conflicts with VoltGuard 18-day lead time; escalation ready for review.',
      kind: 'escalation',
      changeId: 'EC-2026-002',
      targetTab: 'approval',
      createdAt: '2026-12-02T12:00:00Z',
      read: false,
    },
    {
      id: 'NTF-007',
      recipientRole: 'Admin',
      title: 'ERP snapshot verified (100/100)',
      body: '54 baseline records loaded across parts, BOMs, purchase orders, and suppliers.',
      kind: 'plan_approved',
      changeId: 'EC-2026-001',
      targetTab: 'command',
      createdAt: '2026-12-03T08:00:00Z',
      read: true,
    },
  ];
}

export function isTaskOverdue(task: WorkflowTask, planningDate: string): boolean {
  if (task.status === 'Done') return false;
  return diffDaysISO(planningDate, task.dueDate) < 0;
}

export function getTaskBlockingOwner(
  task: WorkflowTask,
  allTasks: WorkflowTask[]
): WorkspaceRole | null {
  if (task.status !== 'Blocked' || !task.dependsOnTaskId) return null;
  const visited = new Set<string>();
  let currId: string | undefined = task.dependsOnTaskId;
  while (currId && !visited.has(currId)) {
    visited.add(currId);
    const pred = allTasks.find((t) => t.id === currId);
    if (!pred) return null;
    if (pred.status !== 'Done' && !pred.optionalWaived) {
      return pred.ownerRole;
    }
    currId = pred.dependsOnTaskId;
  }
  return null;
}

export function completeWorkflowTask(params: {
  tasks: WorkflowTask[];
  taskId: string;
  actorName: string;
  note: string;
  nowIso?: string;
}): {
  tasks: WorkflowTask[];
  completedTask: WorkflowTask | null;
  unlockedTask: WorkflowTask | null;
  notification: AppNotification | null;
} {
  const now = params.nowIso ?? new Date().toISOString();
  const target = params.tasks.find((t) => t.id === params.taskId);
  if (!target || target.status === 'Blocked' || target.status === 'Done') {
    return { tasks: params.tasks, completedTask: null, unlockedTask: null, notification: null };
  }

  let updated = params.tasks.map((t) =>
    t.id === params.taskId
      ? {
          ...t,
          status: 'Done' as const,
          completionNote: params.note,
          completedAt: now,
          completedBy: params.actorName,
        }
      : t
  );

  // Unlock immediate dependent (and auto-waive optional Quality step if non-mandatory)
  let unlockedTask: WorkflowTask | null = null;
  let prevDoneId = params.taskId;
  while (true) {
    const dep = updated.find((t) => t.dependsOnTaskId === prevDoneId);
    if (!dep) break;
    if (dep.optionalWaived && dep.status === 'Blocked') {
      updated = updated.map((t) =>
        t.id === dep.id
          ? {
              ...t,
              status: 'Done' as const,
              completionNote: 'Auto-waived (non-mandatory change)',
              completedAt: now,
              completedBy: 'Workflow Rule',
            }
          : t
      );
      prevDoneId = dep.id;
      continue;
    }
    if (dep.status === 'Blocked') {
      updated = updated.map((t) => (t.id === dep.id ? { ...t, status: 'To do' as const } : t));
      unlockedTask = updated.find((t) => t.id === dep.id) ?? null;
    }
    break;
  }

  const completedTask = updated.find((t) => t.id === params.taskId) ?? null;

  const notification: AppNotification | null = unlockedTask
    ? {
        id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientRole: unlockedTask.ownerRole,
        title: `Handed to ${unlockedTask.ownerRole}: ${unlockedTask.changeId}`,
        body: `${params.actorName} completed "${target.title}" (${params.note}). Your task "${unlockedTask.title}" is now unlocked.`,
        kind: 'task_assigned',
        changeId: unlockedTask.changeId,
        targetTab: unlockedTask.targetTab,
        createdAt: now,
        read: false,
      }
    : null;

  return { tasks: updated, completedTask, unlockedTask, notification };
}

export function reopenTasksForRevision(params: {
  tasks: WorkflowTask[];
  changeId: string;
  targetRole: WorkspaceRole;
  requestedByRole: WorkspaceRole;
}): { tasks: WorkflowTask[]; reopenedTask: WorkflowTask | null } {
  const changeTasks = params.tasks
    .filter((t) => t.changeId === params.changeId)
    .sort((a, b) => a.stepOrder - b.stepOrder);

  const targetTask =
    changeTasks.find((t) => t.ownerRole === params.targetRole) ??
    changeTasks.find((t) => t.ownerRole === 'Planner') ??
    changeTasks[0];

  if (!targetTask) {
    return { tasks: params.tasks, reopenedTask: null };
  }

  // Reopen target task to 'To do' and reset strictly downstream tasks to 'Blocked'
  // Upstream tasks before targetTask (e.g. Engineer spec confirmation when Finance asks Planner to revise) stay Done!
  const updated = params.tasks.map((t) => {
    if (t.changeId !== params.changeId) return t;
    if (t.stepOrder === targetTask.stepOrder) {
      return {
        ...t,
        status: 'To do' as const,
        completionNote: `Reopened by ${params.requestedByRole}`,
        completedAt: undefined,
        completedBy: undefined,
      };
    }
    if (t.stepOrder > targetTask.stepOrder) {
      return {
        ...t,
        status: 'Blocked' as const,
        completionNote: undefined,
        completedAt: undefined,
        completedBy: undefined,
      };
    }
    return t;
  });

  return {
    tasks: updated,
    reopenedTask: updated.find((t) => t.id === targetTask.id) ?? null,
  };
}

export function checkFourEyesRule(
  change: EngineeringChange,
  activeRole: UserRole
): { blocked: boolean; reason: string } {
  const norm = normalizeRole(activeRole);
  if (norm === 'Planner') {
    return {
      blocked: true,
      reason:
        'Four-eyes rule: Planners propose cutover plans and cannot approve their own proposals.',
    };
  }
  if (change.proposedByRole && normalizeRole(change.proposedByRole) === norm) {
    return {
      blocked: true,
      reason: `Four-eyes rule: ${norm} proposed this plan, so a different role must approve it.`,
    };
  }
  return { blocked: false, reason: '' };
}
