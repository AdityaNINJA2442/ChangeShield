import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  Lock,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { diffDaysISO, formatWeekdayDisplayDate } from '../lib/dates';
import { formatQty, formatRs } from '../lib/format';
import { DEMO_USERS, useCurrentRole, usePermission } from '../lib/roles';
import { getTaskBlockingOwner, isChangeSafetyOrMandatory, isTaskOverdue } from '../lib/workflow';
import {
  AnimatedCheckmark,
  AnimatedNumber,
  HeroBand,
  HeroHeadline,
  LockWobbleHint,
  RiskBadge,
  StatusTag,
} from '../components/ui';
import type {
  AppRouteTab,
  DataQualityReport,
  PurchaseOrder,
  Recommendation,
  WorkflowTask,
  WorkspaceDataset,
  WorkspaceRole,
} from '../types';

export function MyWorkPage({
  dataset,
  recommendations,
  tasks,
  confirmedPoIds,
  dataQuality,
  isCustomData = false,
  onSelectChange,
  onNavigate,
  onConfirmPo,
  onOpenCsvModal,
  onOpenAssumptionsModal,
  onSwitchRole,
}: {
  dataset: WorkspaceDataset;
  recommendations: Record<string, Recommendation>;
  tasks: WorkflowTask[];
  confirmedPoIds: string[];
  dataQuality: DataQualityReport;
  isCustomData?: boolean;
  onSelectChange: (changeId: string) => void;
  onNavigate: (tab: AppRouteTab) => void;
  onConfirmPo: (po: PurchaseOrder) => void;
  onOpenCsvModal: () => void;
  onOpenAssumptionsModal: () => void;
  onSwitchRole: (role: WorkspaceRole) => void;
}) {
  const { role, user } = useCurrentRole();
  const createPerm = usePermission('create');
  const confirmPoPerm = usePermission('confirm_po');
  const importPerm = usePermission('import_data');
  const assumptionsPerm = usePermission('edit_assumptions');

  const planningDate = dataset.assumptions.planningDate;
  const myTasks = tasks
    .filter((t) => t.ownerRole === role)
    .sort((a, b) => {
      const rank = { 'To do': 0, 'In progress': 1, Blocked: 2, Done: 3 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return a.dueDate.localeCompare(b.dueDate);
    });

  const openMyTasks = myTasks.filter((t) => t.status === 'To do' || t.status === 'In progress');
  const overdueMyTasks = myTasks.filter((t) => isTaskOverdue(t, planningDate));

  const openChanges = dataset.changes.filter(
    (c) => c.status !== 'Approved' && c.status !== 'Rejected'
  );
  const escalatedChanges = openChanges.filter(
    (c) => c.status === 'Escalated' || recommendations[c.id]?.escalation?.required
  );
  const mandatoryChanges = openChanges.filter((c) => isChangeSafetyOrMandatory(c));

  const affectedOldPartIds = new Set(openChanges.map((c) => c.oldPartId));
  const openPosAwaitingAction = dataset.purchaseOrders.filter(
    (po) => po.status !== 'Cancelled' && affectedOldPartIds.has(po.partId)
  );
  const unconfirmedPos = openPosAwaitingAction.filter((po) => !confirmedPoIds.includes(po.id));

  const restrictedSupplierParts = dataset.supplierParts.filter(
    (sp) => sp.approvalStatus === 'Restricted'
  );

  const totalExposureRs = openChanges.reduce((sum, c) => {
    const rec = recommendations[c.id];
    return sum + (rec?.baseline.reuse.trulyStrandedExposureRs ?? 0);
  }, 0);

  const totalCostSavedRs = openChanges.reduce((sum, c) => {
    const rec = recommendations[c.id];
    return sum + Math.max(0, rec?.deltas.totalCostSavedRs ?? 0);
  }, 0);

  const openChangeTask = (changeId: string, tab: AppRouteTab) => {
    onSelectChange(changeId);
    onNavigate(tab);
  };

  let verdictText = '';
  let kpis: Array<{
    label: string;
    value: number;
    formatter?: (n: number) => string;
    subtext: string;
    tone?: 'default' | 'accent' | 'risk' | 'success';
  }> = [];

  if (role === 'Planner') {
    const analysingCount = openChanges.filter((c) => c.status === 'Under Analysis').length;
    const readyToPropose = openMyTasks.length;
    const returnedCount = dataset.changes.filter((c) =>
      c.approvals.some((a) => a.status === 'RevisionRequested')
    ).length;
    verdictText =
      readyToPropose > 0
        ? `You have ${readyToPropose} open planning task${readyToPropose === 1 ? '' : 's'} and ${analysingCount} change${analysingCount === 1 ? '' : 's'} in active review.`
        : 'All planning proposals are currently routed for downstream sign-off.';
    kpis = [
      { label: 'Analysing now', value: analysingCount, subtext: 'Open changes in review' },
      { label: 'Ready to propose', value: readyToPropose, subtext: 'Unlocked Planner tasks', tone: 'accent' },
      { label: 'Sent back to me', value: returnedCount, subtext: 'Revision requested', tone: returnedCount > 0 ? 'risk' : 'default' },
      {
        label: 'Potential savings',
        value: totalCostSavedRs,
        formatter: formatRs,
        subtext: isCustomData ? 'On uploaded scenario' : 'On illustrative scenarios',
        tone: 'success',
      },
    ];
  } else if (role === 'Engineer') {
    const awaitingConfirm = openChanges.filter((c) =>
      tasks.some((t) => t.changeId === c.id && t.ownerRole === 'Engineer' && t.status !== 'Done')
    ).length;
    verdictText =
      overdueMyTasks.length > 0
        ? `${overdueMyTasks.length} engineering confirmation is overdue (${overdueMyTasks[0].changeId}) — confirm the date boundary so Planning can proceed.`
        : `You have ${awaitingConfirm} change${awaitingConfirm === 1 ? '' : 's'} awaiting engineering spec or date-window confirmation.`;
    kpis = [
      { label: 'Waiting for confirm', value: awaitingConfirm, subtext: 'Spec & date window checks', tone: 'accent' },
      { label: 'Overdue tasks', value: overdueMyTasks.length, subtext: `As of ${formatWeekdayDisplayDate(planningDate)}`, tone: overdueMyTasks.length > 0 ? 'risk' : 'success' },
      { label: 'Mandatory flags', value: mandatoryChanges.length, subtext: 'Safety / compliance rules' },
      { label: 'Open changes', value: openChanges.length, subtext: 'Active in 45-day plan' },
    ];
  } else if (role === 'Buyer') {
    const freeCancelCount = openPosAwaitingAction.filter(
      (po) => po.cancellable && po.cancellationFeePct === 0
    ).length;
    verdictText =
      unconfirmedPos.length > 0
        ? `${unconfirmedPos.length} purchase order${unconfirmedPos.length === 1 ? '' : 's'} on replaced parts need supplier confirmation.`
        : 'All purchase orders on open changes have been confirmed with suppliers.';
    kpis = [
      { label: 'POs needing action', value: unconfirmedPos.length, subtext: 'Unconfirmed open orders', tone: 'accent' },
      { label: 'Free to cancel', value: freeCancelCount, subtext: '0% cancellation fee', tone: 'success' },
      { label: 'Unlocked tasks', value: openMyTasks.length, subtext: 'Ready for Buyer review' },
      { label: 'Confirmed POs', value: confirmedPoIds.length, subtext: 'Logged with suppliers' },
    ];
  } else if (role === 'Supply Chain Manager') {
    const awaitingScm = openChanges.filter(
      (c) => c.approvals.find((a) => a.status === 'Pending')?.role === 'Supply Chain Manager'
    ).length;
    verdictText =
      escalatedChanges.length > 0
        ? `${escalatedChanges.length} mandatory change${escalatedChanges.length === 1 ? ' has' : 's have'} a rule conflict requiring executive escalation resolution.`
        : `${awaitingScm} plan${awaitingScm === 1 ? ' is' : 's are'} ready for final cutover approval.`;
    kpis = [
      { label: 'Conflict escalations', value: escalatedChanges.length, subtext: 'Mandatory rule conflicts', tone: escalatedChanges.length > 0 ? 'risk' : 'success' },
      { label: 'Waiting my sign-off', value: awaitingScm, subtext: 'Final executive release', tone: 'accent' },
      { label: 'Open changes', value: openChanges.length, subtext: 'Across plants' },
      { label: 'Money tied up', value: totalExposureRs, formatter: formatRs, subtext: 'At baseline dates' },
    ];
  } else if (role === 'Finance') {
    const awaitingFinance = openChanges.filter(
      (c) =>
        c.status === 'Awaiting Approval' &&
        c.approvals.find((a) => a.status === 'Pending')?.role === 'Finance'
    ).length;
    const totalRecovery = openChanges.reduce((sum, c) => {
      const rec = recommendations[c.id];
      const plan = rec?.recommended ?? rec?.baseline;
      return sum + (plan?.reuse.dispositionRecoveryRs ?? 0);
    }, 0);
    verdictText =
      awaitingFinance > 0
        ? `${awaitingFinance} change${awaitingFinance === 1 ? ' is' : 's are'} waiting for your cost and leftover stock disposal sign-off.`
        : `Monitoring ${formatRs(totalExposureRs)} in baseline tied-up stock exposure across open changes.`;
    kpis = [
      { label: 'Cost approvals ready', value: awaitingFinance, subtext: 'Next in approval chain', tone: 'accent' },
      { label: 'Baseline exposure', value: totalExposureRs, formatter: formatRs, subtext: 'Truly stranded stock', tone: 'risk' },
      { label: 'Disposal recovery', value: totalRecovery, formatter: formatRs, subtext: 'Estimated net salvage', tone: 'success' },
      {
        label: 'Net savings',
        value: totalCostSavedRs,
        formatter: formatRs,
        subtext: isCustomData ? 'On uploaded scenario' : 'On illustrative scenarios',
      },
    ];
  } else if (role === 'Quality') {
    verdictText =
      mandatoryChanges.length > 0
        ? `${mandatoryChanges.length} mandatory safety/compliance change requires Quality verification, and ${restrictedSupplierParts.length} alternate supplier is marked Restricted.`
        : 'No mandatory safety or compliance changes are pending Quality sign-off.';
    kpis = [
      { label: 'Mandatory sign-offs', value: mandatoryChanges.length, subtext: 'Safety / RoHS directives', tone: mandatoryChanges.length > 0 ? 'risk' : 'success' },
      { label: 'Restricted sources', value: restrictedSupplierParts.length, subtext: 'Blocked by R-SUP-01', tone: 'accent' },
      { label: 'Open Quality tasks', value: openMyTasks.length, subtext: 'Unlocked for review' },
      { label: 'Data quality', value: dataQuality.score, subtext: 'Out of 100 points', tone: 'success' },
    ];
  } else {
    verdictText = `ERP workspace health is ${dataQuality.score}/100 across ${dataQuality.checkedRecords} normalized records with ${DEMO_USERS.length} active role accounts.`;
    kpis = [
      { label: 'Data quality score', value: dataQuality.score, subtext: 'Out of 100', tone: dataQuality.score >= 95 ? 'success' : 'accent' },
      { label: 'Records validated', value: dataQuality.checkedRecords, subtext: 'Parts, BOM, POs, suppliers' },
      { label: 'Active role users', value: DEMO_USERS.length, subtext: 'Demo SSO simulation' },
      { label: 'Open changes', value: openChanges.length, subtext: 'In workspace' },
    ];
  }

  const nextTaskForFooter = openMyTasks[0] ?? myTasks.find((t) => t.status === 'Blocked');
  const firstName = user.name.split(' ')[0];

  return (
    <div>
      {/* Hero Band */}
      <HeroBand>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--accent-text)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>My work · {user.role}</span>
            </span>
            <span className="rounded-[6px] border border-[var(--hero-border)] bg-[var(--neutral-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--hero-text-2)]">
              {user.title}
            </span>
          </div>

          <HeroHeadline
            text={`Good morning, ${user.name}`}
            emphasizeWord={firstName}
            secondaryWords={['morning,']}
          />

          <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--hero-text-2)]">{verdictText}</p>
        </div>
      </HeroBand>

      {/* Overlapping KPI Cards + Primary Role Work List */}
      <div className="relative z-10 mx-auto -mt-10 max-w-[1200px] space-y-8 px-4 pb-12 sm:px-6">
        {/* Max 4 Role KPI Cards */}
        <section aria-label={`${role} summary`} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => {
            const color =
              kpi.tone === 'risk'
                ? 'var(--risk-text)'
                : kpi.tone === 'success'
                  ? 'var(--success-text)'
                  : kpi.tone === 'accent'
                    ? 'var(--secondary-accent-text)'
                    : 'var(--text)';
            return (
              <div key={kpi.label} className="ct-card-lift p-5 min-w-0">
                <div className="text-[13px] font-medium text-[var(--text-2)] truncate">
                  {kpi.label}
                </div>
                <div
                  className="mt-2 font-display text-3xl xl:text-4xl font-bold leading-none whitespace-nowrap"
                  style={{ color }}
                >
                  <AnimatedNumber value={kpi.value} formatter={kpi.formatter} />
                </div>
                <p className="mt-2 text-xs text-[var(--text-3)]">{kpi.subtext}</p>
              </div>
            );
          })}
        </section>

        {/* Primary Role-Specific Work Section */}
        {role === 'Buyer' ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--text)]">
                  Purchase orders awaiting supplier confirmation
                </h2>
                <p className="text-xs text-[var(--text-2)]">
                  Only Procurement (Buyer) can lock supplier PO cancellations or pull-in terms.
                </p>
              </div>
            </div>

            <div className="ct-card divide-y divide-[var(--border)] overflow-hidden">
              {openPosAwaitingAction.map((po) => {
                const supplier = dataset.suppliers.find((s) => s.id === po.supplierId);
                const relatedChange = openChanges.find((c) => c.oldPartId === po.partId);
                const isConfirmed = confirmedPoIds.includes(po.id);
                const canFreeCancel = po.cancellable && po.cancellationFeePct === 0;
                return (
                  <div
                    key={po.id}
                    className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded bg-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-fg)]">
                          {po.id}
                        </span>
                        <span className="font-mono font-medium text-[var(--text)]">
                          {po.partId} · {formatQty(po.qty)} u
                        </span>
                        <span className="text-[var(--text-2)]">
                          from {supplier?.name ?? po.supplierId}
                        </span>
                        {relatedChange && (
                          <span className="font-mono text-[11px] text-[var(--text-3)]">
                            ({relatedChange.id})
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[var(--text)]">
                        {po.status} · Due {formatWeekdayDisplayDate(po.dueDate)} ·{' '}
                        {canFreeCancel
                          ? `Free cancel (${po.cancellationNoticeDays}d notice)`
                          : po.cancellable
                            ? `${po.cancellationFeePct}% fee (${po.cancellationNoticeDays}d notice)`
                            : 'Non-cancellable'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {isConfirmed ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--success)] bg-[var(--success-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--success-text)]">
                          <AnimatedCheckmark size={14} color="var(--success-text)" />
                          <span>Confirmed with supplier</span>
                        </span>
                      ) : confirmPoPerm.allowed ? (
                        <button
                          type="button"
                          onClick={() => onConfirmPo(po)}
                          className="ct-btn-secondary !h-9 px-3.5 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.75} />
                          <span>Confirm with supplier</span>
                        </button>
                      ) : (
                        <LockWobbleHint
                          label="Confirm with supplier"
                          reason={confirmPoPerm.reason}
                        />
                      )}

                      {relatedChange && (
                        <button
                          type="button"
                          onClick={() => openChangeTask(relatedChange.id, 'suppliers')}
                          className="text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] underline-offset-4 hover:underline"
                        >
                          Open suppliers
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : role === 'Admin' ? (
          <div className="space-y-6">
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="ct-card p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[var(--text-2)]" strokeWidth={1.75} />
                    <h2 className="font-display text-lg font-bold text-[var(--text)]">
                      ERP CSV imports &amp; quality
                    </h2>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[var(--success-text)]">
                    {dataQuality.score}/100
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-2)]">
                  Import replacement parts, BOM structures, open purchase orders, or supplier lead times. Only Workspace Admin can overwrite ERP tables.
                </p>
                {importPerm.allowed ? (
                  <button
                    type="button"
                    onClick={onOpenCsvModal}
                    className="ct-btn-secondary !h-9 px-3.5 text-xs"
                  >
                    Open CSV import &amp; quality
                  </button>
                ) : (
                  <LockWobbleHint label="Open CSV import" reason={importPerm.reason} />
                )}
              </div>

              <div className="ct-card p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-[var(--text-2)]" strokeWidth={1.75} />
                  <h2 className="font-display text-lg font-bold text-[var(--text)]">
                    Economic assumptions
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-2)]">
                  Carrying cost factor ({dataset.assumptions.carryingCostFactor}), shortage penalty (
                  {formatRs(dataset.assumptions.shortagePenaltyPerUnit)}/u), and expedite rate (
                  {formatRs(dataset.assumptions.expediteCostPerDay)}/day).
                </p>
                {assumptionsPerm.allowed ? (
                  <button
                    type="button"
                    onClick={onOpenAssumptionsModal}
                    className="ct-btn-secondary !h-9 px-3.5 text-xs"
                  >
                    Edit planning assumptions
                  </button>
                ) : (
                  <LockWobbleHint label="Edit assumptions" reason={assumptionsPerm.reason} />
                )}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-xl font-bold text-[var(--text)]">
                Workspace demo accounts
              </h2>
              <div className="ct-card divide-y divide-[var(--border)] overflow-hidden">
                {DEMO_USERS.map((member) => (
                  <div
                    key={member.email}
                    className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] font-mono text-[11px] font-bold text-[var(--accent-fg)] shrink-0">
                        {member.avatar}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text)] truncate">
                          {member.name} · {member.role}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-3)] truncate">
                          {member.email}
                        </p>
                      </div>
                    </div>
                    {member.role === role ? (
                      <span className="font-mono text-xs font-semibold text-[var(--success-text)]">
                        Active session
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSwitchRole(member.role)}
                        className="ct-btn-secondary !h-8 px-3 text-xs self-start sm:self-center"
                      >
                        Switch to {member.role}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Role-specific Tasks List */}
            <section className="space-y-3">
              <h2 className="font-display text-xl font-bold text-[var(--text)]">
                {role === 'Planner'
                  ? 'My planning tasks & proposals'
                  : role === 'Engineer'
                    ? 'Engineering confirmations assigned to me'
                    : role === 'Supply Chain Manager'
                      ? 'Escalations & final cutover approvals'
                      : role === 'Finance'
                        ? 'Cost approvals & exposure reviews'
                        : 'Mandatory safety & compliance queue'}
              </h2>

              <div className="ct-card divide-y divide-[var(--border)] overflow-hidden">
                {myTasks.map((task) => {
                  const change = dataset.changes.find((c) => c.id === task.changeId);
                  const rec = change ? recommendations[change.id] : undefined;
                  const overdue = isTaskOverdue(task, planningDate);
                  const daysDelta = diffDaysISO(planningDate, task.dueDate);
                  const blockingOwner = getTaskBlockingOwner(task, tasks);

                  return (
                    <div
                      key={task.id}
                      className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded bg-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-fg)]">
                            {task.changeId}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-2)]">
                            Step {task.stepOrder} of 6
                          </span>
                          {change && <StatusTag status={change.status} />}
                          {rec && (
                            <RiskBadge
                              risk={rec.baseline.riskLevel}
                              feasible={!rec.escalation?.required}
                            />
                          )}
                          {overdue && (
                            <span className="inline-flex items-center gap-1 rounded-[6px] bg-[var(--risk-tint)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--risk-text)]">
                              <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                              <span>Overdue by {Math.abs(daysDelta)}d</span>
                            </span>
                          )}
                        </div>

                        <p className="font-display text-lg font-semibold text-[var(--text)]">
                          {task.title}
                        </p>
                        <p className="text-xs leading-relaxed text-[var(--text-2)]">
                          {task.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-[var(--text-3)]">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                            <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>Due {formatWeekdayDisplayDate(task.dueDate)}</span>
                          </span>
                          {task.status === 'Blocked' && blockingOwner && (
                            <span className="inline-flex items-center gap-1 text-[var(--text-2)] font-medium">
                              <Lock className="h-3 w-3" strokeWidth={1.75} />
                              <span>Waiting for {blockingOwner}</span>
                            </span>
                          )}
                          {task.status === 'Done' && task.completionNote && (
                            <span className="inline-flex items-center gap-1 text-[var(--success-text)] font-medium">
                              <AnimatedCheckmark size={13} color="var(--success-text)" />
                              <span>{task.completionNote}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {task.status === 'Blocked' ? (
                        <LockWobbleHint
                          label="Blocked"
                          reason={`Waiting for ${blockingOwner ?? 'previous step'} to finish first`}
                          className="self-start sm:self-center shrink-0"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => openChangeTask(task.changeId, task.targetTab)}
                          className="ct-btn-secondary !h-10 !px-3.5 text-xs self-start sm:self-center shrink-0"
                        >
                          <span>{task.status === 'Done' ? 'View change' : 'Open task'}</span>
                          <span className="ct-sec-arrow-box">
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Quality extra policy alert card if restricted suppliers exist */}
            {role === 'Quality' && restrictedSupplierParts.length > 0 && (
              <section className="ct-card p-5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--risk-text)]">
                  <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
                  <span>Restricted supplier policy alert (R-SUP-01)</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-2)]">
                  {restrictedSupplierParts
                    .map((sp) => {
                      const sup = dataset.suppliers.find((s) => s.id === sp.supplierId);
                      return `${sup?.name ?? sp.supplierId} (${sp.partId})`;
                    })
                    .join(' and ')}{' '}
                  cannot be used automatically without a Quality &amp; Engineering waiver.
                </p>
              </section>
            )}
          </div>
        )}

        {/* Single Clear Footer Primary CTA */}
        <footer className="flex flex-wrap items-center gap-6 pt-2">
          {role === 'Planner' && createPerm.allowed ? (
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="ct-btn-primary"
            >
              <span>Start a new change</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          ) : nextTaskForFooter ? (
            <button
              type="button"
              onClick={() =>
                openChangeTask(nextTaskForFooter.changeId, nextTaskForFooter.targetTab)
              }
              className="ct-btn-primary"
            >
              <span>Open {nextTaskForFooter.changeId} task</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('command')}
              className="ct-btn-primary"
            >
              <span>View all changes</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('command')}
            className="text-sm font-medium text-[var(--text-2)] hover:text-[var(--text)] underline-offset-4 hover:underline transition-colors"
          >
            All changes overview
          </button>
        </footer>
      </div>
    </div>
  );
}
