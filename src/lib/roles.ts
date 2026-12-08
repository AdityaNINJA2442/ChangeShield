import React, { createContext, useContext } from 'react';
import type { DemoUser, UserRole, WorkspaceRole } from '../types';

export type Permission =
  | 'view'
  | 'create'
  | 'edit'
  | 'run_scenario'
  | 'confirm_po'
  | 'propose'
  | 'approve'
  | 'escalate'
  | 'import_data'
  | 'edit_assumptions'
  | 'view_audit';

export const DEMO_PASSWORD = 'demo123';

export const DEMO_USERS: DemoUser[] = [
  {
    role: 'Planner',
    email: 'planner@demo.changeshield.app',
    name: 'Priya Nair',
    title: 'Production Planner',
    avatar: 'PN',
    summary: 'Analyses material impact, tests switch dates, and proposes cutover plans.',
  },
  {
    role: 'Engineer',
    email: 'engineer@demo.changeshield.app',
    name: 'Vikram Mehta',
    title: 'Manufacturing Engineer',
    avatar: 'VM',
    summary: 'Confirms part specs, mandatory safety flags, and allowed date windows.',
  },
  {
    role: 'Buyer',
    email: 'buyer@demo.changeshield.app',
    name: 'Rohan Kapoor',
    title: 'Procurement Buyer',
    avatar: 'RK',
    summary: 'Confirms PO cancellations, supplier lead times, and expedite terms.',
  },
  {
    role: 'Supply Chain Manager',
    email: 'scm@demo.changeshield.app',
    name: 'Ananya Rao',
    title: 'Supply Chain Manager',
    avatar: 'AR',
    summary: 'Resolves rule conflicts and gives final cutover sign-off.',
  },
  {
    role: 'Finance',
    email: 'finance@demo.changeshield.app',
    name: 'Meera Joshi',
    title: 'Finance Controller',
    avatar: 'MJ',
    summary: 'Approves tied-up stock exposure, disposal recovery, and total cost.',
  },
  {
    role: 'Quality',
    email: 'quality@demo.changeshield.app',
    name: 'Suresh Iyer',
    title: 'Quality Lead',
    avatar: 'SI',
    summary: 'Signs off mandatory safety and compliance engineering changes.',
  },
  {
    role: 'Admin',
    email: 'admin@demo.changeshield.app',
    name: 'Devika Sen',
    title: 'Workspace Admin',
    avatar: 'DS',
    summary: 'Manages ERP CSV imports, data quality checks, assumptions, and demo users.',
  },
];

export const ROLE_PERMISSIONS: Record<WorkspaceRole, Record<Permission, boolean>> = {
  Planner: {
    view: true,
    create: true,
    edit: true,
    run_scenario: true,
    confirm_po: false,
    propose: true,
    approve: false,
    escalate: true,
    import_data: false,
    edit_assumptions: false,
    view_audit: true,
  },
  Engineer: {
    view: true,
    create: true,
    edit: true,
    run_scenario: true,
    confirm_po: false,
    propose: false,
    approve: true,
    escalate: true,
    import_data: false,
    edit_assumptions: false,
    view_audit: true,
  },
  Buyer: {
    view: true,
    create: false,
    edit: false,
    run_scenario: true,
    confirm_po: true,
    propose: false,
    approve: true,
    escalate: false,
    import_data: false,
    edit_assumptions: false,
    view_audit: true,
  },
  'Supply Chain Manager': {
    view: true,
    create: false,
    edit: true,
    run_scenario: true,
    confirm_po: false,
    propose: true,
    approve: true,
    escalate: true,
    import_data: false,
    edit_assumptions: true,
    view_audit: true,
  },
  Finance: {
    view: true,
    create: false,
    edit: false,
    run_scenario: false,
    confirm_po: false,
    propose: false,
    approve: true,
    escalate: false,
    import_data: false,
    edit_assumptions: true,
    view_audit: true,
  },
  Quality: {
    view: true,
    create: false,
    edit: false,
    run_scenario: false,
    confirm_po: false,
    propose: false,
    approve: true,
    escalate: true,
    import_data: false,
    edit_assumptions: false,
    view_audit: true,
  },
  Admin: {
    view: true,
    create: true,
    edit: true,
    run_scenario: true,
    confirm_po: true,
    propose: true,
    approve: true,
    escalate: true,
    import_data: true,
    edit_assumptions: true,
    view_audit: true,
  },
};

export const PERMISSION_OWNER_LABEL: Record<Permission, string> = {
  view: 'Workspace member',
  create: 'Planner, Engineer, or Admin',
  edit: 'Planner, Engineer, Supply Chain Manager, or Admin',
  run_scenario: 'Planner, Engineer, Buyer, Supply Chain Manager, or Admin',
  confirm_po: 'Procurement (Buyer)',
  propose: 'Planner or Supply Chain Manager',
  approve: 'an Approver role (Engineer, Buyer, Quality, Finance, or Supply Chain Manager)',
  escalate: 'Planner, Engineer, Quality, or Supply Chain Manager',
  import_data: 'Workspace Admin',
  edit_assumptions: 'Finance, Supply Chain Manager, or Admin',
  view_audit: 'Workspace member',
};

export function normalizeRole(role: UserRole | string | undefined): WorkspaceRole {
  switch (role) {
    case 'Engineering Approver':
    case 'Engineer':
      return 'Engineer';
    case 'Procurement Approver':
    case 'Buyer':
      return 'Buyer';
    case 'Finance Approver':
    case 'Finance':
      return 'Finance';
    case 'Supply Chain Manager':
      return 'Supply Chain Manager';
    case 'Quality':
      return 'Quality';
    case 'Admin':
      return 'Admin';
    case 'Planner':
    default:
      return 'Planner';
  }
}

export function getDemoUserByRole(role: UserRole): DemoUser {
  const norm = normalizeRole(role);
  return DEMO_USERS.find((u) => u.role === norm) ?? DEMO_USERS[0];
}

export function findDemoUserByEmail(email: string): DemoUser | undefined {
  const clean = email.trim().toLowerCase();
  return DEMO_USERS.find((u) => u.email.toLowerCase() === clean);
}

export function canRole(role: UserRole, permission: Permission): boolean {
  const norm = normalizeRole(role);
  return Boolean(ROLE_PERMISSIONS[norm]?.[permission]);
}

export function getPermissionDenialReason(permission: Permission, currentRole?: UserRole): string {
  if (permission === 'approve' && normalizeRole(currentRole) === 'Planner') {
    return 'Planners propose plans and cannot approve them (four-eyes rule).';
  }
  return `Only ${PERMISSION_OWNER_LABEL[permission]} can do this.`;
}

interface RoleContextValue {
  role: WorkspaceRole;
  user: DemoUser;
}

const RoleContext = createContext<RoleContextValue>({
  role: 'Planner',
  user: DEMO_USERS[0],
});

export function RoleProvider({
  role,
  children,
}: {
  role: WorkspaceRole;
  children: React.ReactNode;
}) {
  const user = getDemoUserByRole(role);
  return React.createElement(RoleContext.Provider, { value: { role, user } }, children);
}

export function useCurrentRole(): RoleContextValue {
  return useContext(RoleContext);
}

export function useCan(permission: Permission): boolean {
  const { role } = useContext(RoleContext);
  return canRole(role, permission);
}

export function usePermission(permission: Permission): { allowed: boolean; reason: string } {
  const { role } = useContext(RoleContext);
  const allowed = canRole(role, permission);
  return {
    allowed,
    reason: allowed ? '' : getPermissionDenialReason(permission, role),
  };
}
