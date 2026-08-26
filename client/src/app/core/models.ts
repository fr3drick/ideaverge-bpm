export interface PermissionDef {
  key: string;
  label: string;
  group: string;
}

export interface Role {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem?: boolean;
  userCount?: number;
}

/** Review state of a tenant, distinct from `active` (which is suspension). */
export type OrganisationStatus = 'pending' | 'approved' | 'rejected';

export interface OrganisationRef {
  id: string;
  name: string;
  slug: string;
  active?: boolean;
  status?: OrganisationStatus;
  rejectionReason?: string;
  submittedAt?: string | null;
}

export interface Organisation {
  _id: string;
  name: string;
  slug: string;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  website?: string;
  staffCount?: number | null;
  status: OrganisationStatus;
  rejectionReason?: string;
  selfSignup?: boolean;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  active: boolean;
  userCount?: number;
  createdAt: string;
  /** The Super Admin who registered or was provisioned for the organisation. */
  admin?: { name: string; email: string } | null;
}

/** What a self-onboarding organisation tells us about itself. */
export interface OrganisationRegistration {
  name: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  city: string;
  state: string;
  country: string;
  website: string;
  staffCount: number | null;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  isPlatformAdmin?: boolean;
  createdAt?: string;
  organisation: OrganisationRef | null;
  role: Role | null;
}

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';

export interface FieldDef {
  key?: string;
  label: string;
  type: FieldType;
  required: boolean;
  options: string[];
  placeholder?: string;
}

export interface RoleRef {
  _id: string;
  name: string;
}

export interface StepDef {
  name: string;
  approverRoles: (RoleRef | string)[];
  instructions?: string;
}

export interface ProcessDefinition {
  _id: string;
  name: string;
  key: string;
  category: string;
  description: string;
  initiatorRoles: (RoleRef | string)[];
  fields: FieldDef[];
  steps: StepDef[];
  active: boolean;
}

export interface SnapshotStep {
  name: string;
  instructions?: string;
  approverRoles: { id: string; name: string }[];
}

export interface Snapshot {
  name: string;
  key: string;
  category: string;
  description: string;
  fields: FieldDef[];
  steps: SnapshotStep[];
}

export interface HistoryEntry {
  action: 'submitted' | 'approved' | 'rejected' | 'returned' | 'resubmitted';
  byName: string;
  roleName?: string;
  stepIndex: number;
  stepName: string;
  comment: string;
  at: string;
}

export type InstanceStatus = 'in_progress' | 'approved' | 'rejected' | 'returned';

export interface ProcessInstance {
  _id: string;
  reference: string;
  definitionSnapshot: Snapshot;
  initiator: string;
  initiatorName: string;
  data: Record<string, unknown>;
  currentStep: number;
  status: InstanceStatus;
  history: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
  nudges?: Nudge[];
}

export interface Viewer {
  canAct: boolean;
  canResubmit: boolean;
  isInitiator: boolean;
  /** False while the cooldown is running, so the button is not offered. */
  canNudge: boolean;
  lastNudgedAt: string | null;
  nudgeCooldownHours: number;
}

/** A reminder the initiator sent to whoever the request is sitting with. */
export interface Nudge {
  at: string;
  byName: string;
  step: number;
  recipients: number;
  note: string;
}

export interface AppNotification {
  _id: string;
  message: string;
  instance?: string;
  reference?: string;
  read: boolean;
  createdAt: string;
}

export interface DashboardStats {
  myOpen: number;
  myTasks: number;
  totals: Record<InstanceStatus, number> | null;
  recentMine: ProcessInstance[];
}

export const STATUS_LABELS: Record<InstanceStatus, string> = {
  in_progress: 'In progress',
  approved: 'Approved',
  rejected: 'Rejected',
  returned: 'Returned',
};

export type EmailStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface EmailDelivery {
  _id: string;
  to: string;
  toName?: string;
  subject: string;
  status: EmailStatus;
  attempts: number;
  lastError?: string;
  instance?: string;
  createdAt: string;
  sentAt?: string | null;
  nextAttemptAt?: string;
}

export interface EmailCounts {
  pending: number;
  sent: number;
  failed: number;
  skipped: number;
}
