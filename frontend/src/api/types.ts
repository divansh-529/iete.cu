// Mirrors the Pydantic schemas in backend/app/*/schemas.py.

export type UserStatus = "proposed" | "rejected" | "invited" | "active" | "suspended" | "deactivated";

export interface User {
  id: number;
  email: string;
  full_name: string;
  user_type: string;
  status: UserStatus;
  must_change_password: boolean;
  is_super_admin: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface EffectivePermission {
  code: string;
  scope_type: string;
  scope_id: number | null;
}

export interface Me {
  user: User;
  permissions: EffectivePermission[];
  all_permissions: boolean;
  profile_complete: boolean;
  can_view_members: boolean;
  can_record_members: boolean;
  can_view_roster: boolean;
  can_view_accounts: boolean;
  can_review_hiring: boolean;
}

export interface UserPage {
  items: User[];
  total: number;
}

export interface Permission {
  code: string;
  module: string;
  description: string;
  sensitive: boolean;
}

export interface Role {
  id: number;
  name: string;
  description: string | null;
  permissions: string[];
  active_grant_count: number;
}

export type SubjectType = "user" | "position" | "department";

export interface Grant {
  id: number;
  subject_type: SubjectType;
  subject_id: number;
  permission_code: string | null;
  role_id: number | null;
  role_name: string | null;
  scope_type: string;
  scope_id: number | null;
  scope_name: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  granted_by: number;
  granted_by_name: string | null;
  reason: string;
  created_at: string;
  active: boolean;
}

export interface EffectiveAccess {
  all_permissions: boolean;
  permissions: (EffectivePermission & { via_role: string | null; via_subject: string | null; grant_id: number })[];
}

// ---------------------------------------------------------------- organisation

export interface PersonRef {
  id: number;
  full_name: string;
  email: string;
}

export interface Department {
  id: number;
  name: string;
  description: string | null;
  parent_id: number | null;
  status: "active" | "archived";
  member_count: number;
  position_count: number;
  vacant_positions: number;
  leads: PersonRef[];
}

export interface Holder {
  assignment_id: number;
  user: PersonRef;
  valid_from: string;
}

export interface Position {
  id: number;
  title: string;
  description: string | null;
  department_id: number | null;
  department_name: string | null;
  reports_to_position_id: number | null;
  is_lead: boolean;
  is_deputy: boolean;
  is_category: boolean;
  max_holders: number;
  rank_order: number;
  status: "active" | "archived";
  holders: Holder[];
}

export interface Assignment {
  id: number;
  user: PersonRef;
  position_id: number;
  position_title: string;
  department_id: number | null;
  department_name: string | null;
  valid_from: string;
  valid_to: string | null;
  start_reason: string;
  end_reason: string | null;
  note: string | null;
}

export interface Membership {
  id: number;
  user: PersonRef;
  department_id: number;
  department_name: string;
  valid_from: string;
  valid_to: string | null;
  end_reason: string | null;
}

export interface DepartmentDetail extends Department {
  positions: Position[];
  members: Membership[];
  created_at: string;
}

export interface Profile {
  uid: string | null;
  iete_membership_id: string | null;
  official_email: string | null;
  block: string | null;
  phone: string | null;
  branch: string | null;
  year_of_study: number | null;
  joined_on: string | null;
  lifecycle_status: "onboarding" | "probation" | "active" | "alumni" | "removed";
  responsibilities: string | null;
}

export interface UserOrg {
  user: PersonRef;
  profile: Profile;
  positions: Assignment[];
  memberships: Membership[];
}

export interface ChartNode {
  position_id: number;
  title: string;
  department_id: number | null;
  department_name: string | null;
  reports_to_position_id: number | null;
  is_lead: boolean;
  is_deputy: boolean;
  is_category: boolean;
  max_holders: number;
  holders: PersonRef[];
}

export interface Term {
  id: number;
  name: string;
  starts_on: string;
  ends_on: string;
  is_current: boolean;
}

// ---------------------------------------------------------------- events

export type EventStatus = "draft" | "proposed" | "awaiting_approval" | "approved" | "open_for_registration"
  | "ongoing" | "completed" | "cancelled" | "archived";

export interface Ref {
  id: number;
  name: string;
}

export interface EventSummary {
  id: number;
  name: string;
  slug: string;
  category: string | null;
  status: EventStatus;
  venue: string | null;
  starts_at: string | null;
  ends_at: string | null;
  owner: PersonRef;
  departments: Ref[];
  team_size: number;
  open_tasks: number;
  created_at: string;
}

export interface StatusChange {
  from_status: string | null;
  to_status: string;
  changed_by: PersonRef;
  remarks: string | null;
  changed_at: string;
}

export interface AllowedTransition {
  to_status: EventStatus;
  label: string;
  needs_remarks: boolean;
  tone: "primary" | "secondary" | "danger";
}

export interface EventDetail extends EventSummary {
  description: string | null;
  capacity: number | null;
  budget_planned: string | null;
  is_public: boolean;
  team: { id: number; user: PersonRef; event_role: string; added_at: string }[];
  milestones: { id: number; title: string; due_at: string | null; done_at: string | null }[];
  checklist: { id: number; label: string; sort_order: number; done_at: string | null; done_by: PersonRef | null }[];
  history: StatusChange[];
  allowed_transitions: AllowedTransition[];
  can_edit: boolean;
  can_manage: boolean;
  can_add_tasks: boolean;
}

// ---------------------------------------------------------------- tasks

export type TaskStatus = "not_started" | "assigned" | "in_progress" | "submitted" | "under_review" | "completed" | "rejected";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskAction = "comment" | "edit" | "assign" | "start" | "submit" | "review" | "reopen";

export interface TaskSummary {
  id: number;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_at: string | null;
  overdue: boolean;
  department: Ref | null;
  event: Ref | null;
  assignees: PersonRef[];
  reviewer: PersonRef | null;
  created_at: string;
  updated_at: string;
}

export interface TaskDetail extends TaskSummary {
  description: string | null;
  created_by: PersonRef;
  depends_on: { id: number; title: string; status: TaskStatus }[];
  blocked: boolean;
  submissions: {
    id: number; submitted_by: PersonRef; note: string | null; link_url: string | null; submitted_at: string;
    review_outcome: "accepted" | "changes_requested" | "rejected" | null; reviewed_by: PersonRef | null;
    review_remarks: string | null; reviewed_at: string | null;
  }[];
  comments: { id: number; author: PersonRef; body: string; created_at: string }[];
  history: StatusChange[];
  actions: TaskAction[];
}

// ---------------------------------------------------------------- recruitment

export interface MemberProposal {
  id: number;
  person: PersonRef;
  account_status: UserStatus;
  department: Ref;
  position: Ref | null;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  proposed_by: PersonRef;
  created_at: string;
  decided_by: PersonRef | null;
  decided_at: string | null;
  decision_remarks: string | null;
  email_sent_at: string | null;
  can_decide: boolean;
}

export interface ProposalDecision {
  proposal: MemberProposal;
  email_sent: boolean | null;
  login_url: string;
  default_password: string;
}

// ---------------------------------------------------------------- score cards

export interface ScoreRound {
  id: number;
  title: string;
  status: "open" | "closed";
  opened_at: string;
  closed_at: string | null;
  cards: number;
  entries_given: number;
  entries_expected: number;
}

export interface ScoreSlot {
  slot: string;
  label: string;
  max_points: string;
  points: string | null;
  remarks: string | null;
  scored_by: PersonRef | null;
  given: boolean;
  editable: boolean;
}

export interface ScoreCard {
  card_id: number;
  person: PersonRef;
  category: string;
  category_label: string;
  department: Ref | null;
  slots: ScoreSlot[];
  total: string;
  max_total: string;
}

export interface ToScore {
  round: ScoreRound;
  cards: ScoreCard[];
  my_given: number;
  my_expected: number;
}

export interface PersonScores {
  person: PersonRef;
  cards: (ScoreCard & { round_id: number; round_title: string; closed_at: string | null })[];
  total: string;
  max_total: string;
}

export interface ScoreRank {
  label: string;
  rank: number;
  out_of: number;
}

export interface MyScores extends PersonScores {
  category_label: string | null;
  ranks: ScoreRank[];
}

export interface LeaderboardRow {
  person: PersonRef;
  category_label: string;
  department: string | null;
  rounds: number;
  total: string;
  max_total: string;
  latest: string;
}

// ---------------------------------------------------------------- document tracker

export interface TrackerAccess {
  sees_all: boolean;
}

export interface TrackerSummary {
  id: number;
  title: string;
  reference_no: string | null;
  status: "in_progress" | "completed" | "rejected" | "cancelled";
  assigned_to: PersonRef;
  created_by: PersonRef;
  created_at: string;
  current_step: string | null;
  steps_signed: number;
  steps_total: number;
  last_update_at: string;
  handover: { to: PersonRef; note: string | null; at: string } | null;   // waiting for that person to accept
}

export interface TrackerStep {
  id: number;
  step_no: number;
  authority: string;
  status: "pending" | "submitted" | "returned" | "signed" | "rejected";
}

export interface TrackerEvent {
  id: number;
  kind: string;
  step: string | null;
  happened_on: string | null;
  note: string | null;
  assigned_to: PersonRef | null;
  file_name: string | null;
  by: PersonRef;
  at: string;
}

export interface TrackerDetail extends TrackerSummary {
  description: string | null;
  steps: TrackerStep[];
  timeline: TrackerEvent[];
  can_record: boolean;
  can_manage: boolean;
  can_add_step: boolean;
  can_delete: boolean;
  can_hand_over: boolean;
  can_answer_handover: boolean;
  can_withdraw_handover: boolean;
}

// ---------------------------------------------------------------- notifications

export interface AppNotification {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPage {
  items: AppNotification[];
  unread: number;
}

export interface AuditEvent {
  id: number;
  actor_id: number | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: number | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  created_at: string;
}

export interface PermissionAuditRow {
  id: number;
  actor_id: number | null;
  actor_name: string | null;
  action: string;
  subject_type: string | null;
  subject_id: number | null;
  subject_name: string | null;
  permission_code: string | null;
  role_id: number | null;
  scope_type: string | null;
  scope_id: number | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}

export type DocumentStatus = "draft" | "submitted" | "approved" | "rejected" | "final" | "archived";

export interface FolderList {
  folders: { id: number; name: string; document_count: number }[];
  can_upload: boolean;
  can_manage: boolean;
}

export interface DocumentVersion {
  id: number;
  version_no: number;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: PersonRef;
  uploaded_at: string;
}

export interface DocumentSummary {
  id: number;
  title: string;
  category: string | null;
  description: string | null;
  status: DocumentStatus;
  folder: Ref;
  event: Ref | null;
  created_by: PersonRef;
  created_at: string;
  current_version: DocumentVersion;
}

export interface DocumentDetail extends DocumentSummary {
  versions: DocumentVersion[];
  reviews: { from_status: string | null; to_status: string; remarks: string | null; reviewer: PersonRef; created_at: string }[];
  allowed_reviews: string[];
  can_upload_version: boolean;
  can_delete: boolean;
}

export interface FinAccount {
  id: number;
  name: string;
  description: string | null;
  opening_balance: string;
  opening_date: string;
  active: boolean;
  credits: string;
  debits: string;
  book_balance: string;
  reconciled_to: string | null;
  reconciled_difference: string | null;
}

export interface Transaction {
  id: number;
  code: string;
  txn_type: "income" | "expense" | "transfer_in" | "transfer_out" | "reversal";
  is_credit: boolean;
  account: Ref;
  amount: string;
  txn_date: string;
  counterparty: string | null;
  purpose: string;
  category: string | null;
  payment_mode: string | null;
  payment_reference: string | null;
  event: Ref | null;
  department: Ref | null;
  membership_id: number | null;
  status: "submitted" | "verified" | "posted" | "rejected" | "appealed";
  submitted_by: PersonRef;
  submitted_at: string;
  reversed_by_code: string | null;
  for_chairperson: boolean;
}

export interface Appeal {
  id: number;
  note: string;
  rejection_reason: string | null;
  submitted_by: PersonRef;
  submitted_at: string;
  decided_by: PersonRef | null;
  decided_at: string | null;
  outcome: "approved" | "rejected" | null;
  decision_note: string | null;
  comments: { id: number; body: string; author: PersonRef; created_at: string }[];
}

export interface TransactionDetail extends Transaction {
  verified_by: PersonRef | null;
  verified_at: string | null;
  approved_by: PersonRef | null;
  approved_at: string | null;
  posted_at: string | null;
  rejection_reason: string | null;
  reverses_code: string | null;
  attachments: { id: number; kind: string; original_filename: string; size_bytes: number; added_by: PersonRef; added_at: string }[];
  can_verify: boolean;
  can_approve: boolean;
  can_reject: boolean;
  can_reverse: boolean;
  can_attach: boolean;
  needs_chairperson: boolean;
  appeals: Appeal[];
  can_appeal: boolean;
  can_comment: boolean;
}

export interface Reconciliation {
  id: number;
  account: Ref;
  period_end: string;
  statement_balance: string;
  book_balance: string;
  difference: string;
  notes: string | null;
  reconciled_by: PersonRef;
  reconciled_at: string;
}

export interface MembershipCategory {
  id: number;
  name: string;
  fee: string;
  active: boolean;
}

export interface MembershipRecord {
  id: number;
  membership_no: string;
  user_id: number | null;
  holder_name: string;
  course: string | null;
  study_year: string | null;
  holder_uid: string | null;
  holder_email: string | null;
  category: Ref | null;
  fee_amount: string;
  status: "pending" | "paid" | "waived" | "refunded" | "cancelled";
  valid_from: string | null;
  valid_to: string | null;
  created_at: string;
}

export interface MembershipSummary {
  by_status: Partial<Record<MembershipRecord["status"], number>>;
  by_category: { name: string; count: number }[];
  fees_collected: string;
}

export interface RosterPerson {
  user_id: number;
  name: string;
  email: string;
  uid: string | null;
  mobile: string | null;
  department: string;
  block: string | null;
  position: string | null;
  is_lead: boolean;
}

export interface RosterGroup {
  id: number | null;
  name: string;
  people: RosterPerson[];
}

// ---------------------------------------------------------------- hiring

export type QuestionKind = "short" | "long" | "choice" | "multi" | "link";

export interface HiringQuestion {
  id: string;
  label: string;
  kind: QuestionKind;
  required: boolean;
  help: string | null;
  options: string[];
}

export type DriveStatus = "draft" | "open" | "closed";
export type ApplicationStatus = "applied" | "shortlisted" | "interview" | "selected" | "rejected" | "hired";

export interface HiringDrive {
  id: number;
  title: string;
  slug: string;
  intro: string | null;
  positions: string[];
  questions: HiringQuestion[];
  status: DriveStatus;
  closes_at: string | null;
  created_by: PersonRef;
  created_at: string;
  counts: Record<ApplicationStatus | "total", number>;
}

export interface HiringAccess {
  can_manage: boolean;
  can_review: boolean;
  can_assign: boolean;
  can_delete: boolean;
  can_export: boolean;
  can_grant: boolean;
  is_coordinator: boolean;
}

export interface HiringAccessList {
  managers: { person: PanelPerson; granted_by: PersonRef | null; granted_at: string }[];
  by_position: PanelPerson[];
}

export type RoundStatus = "scheduled" | "passed" | "failed";

export interface RoundBrief {
  id: number;
  round: 1 | 2;
  status: RoundStatus;
  starts_at: string;
}

export interface PanelPerson extends PersonRef {
  role: string | null;
}

export interface InterviewRound extends RoundBrief {
  ends_at: string;
  place: string;
  result_note: string | null;
  panel: PanelPerson[];
  scheduled_by: PersonRef | null;
  decided_by: PersonRef | null;
  /** In charge of pass or fail. */
  decider: PersonRef | null;
  rated_by: number[];
  my_rating: { rating: number; remarks: string } | null;
  /** Everyone's ratings, or null when you may not see them. */
  ratings: { person: PanelPerson; rating: number; remarks: string; at: string }[] | null;
  average: number | null;
  can_rate: boolean;
  can_decide: boolean;
  can_set_decider: boolean;
  /** Select in round 1, with no round 2. */
  can_select_now: boolean;
  can_sit_in: boolean;
  /** Shared by students interviewed together. */
  group_key: string | null;
  group_size: number;
}

export interface GroupStudent extends PlannerApplicant {
  uid: string;
  course: string;
  year: string;
  block: string | null;
  status: ApplicationStatus;
  round: InterviewRound;
}

export interface GroupInterview {
  key: string;
  round: 1 | 2;
  drive_id: number;
  drive_title: string;
  positions: string[];
  current: InterviewRound;
  students: GroupStudent[];
  can_schedule: boolean;
}

export interface ScheduledRound extends InterviewRound {
  application_id: number;
  name: string;
  uid: string;
  phone: string;
  positions: string[];
  preferences: string[];
  drive_title: string;
  coordinator: PersonRef | null;
}

export interface PlannerApplicant {
  id: number;
  full_name: string;
  phone: string;
  positions: string[];
  preferences: string[];
  interview_place: string | null;
}

export interface RoundPlanner {
  round: 1 | 2;
  applicants: PlannerApplicant[];
  positions: string[];
  group_key: string | null;
  panel: PanelPerson[];
  current: InterviewRound | null;
  /** The first of these on the panel is in charge unless someone else is chosen. */
  default_deciders: number[];
  can_set_decider: boolean;
}

export interface Stretch {
  start: string;
  end: string;
}

export interface FreeTimeOf {
  slots: Stretch[];
  busy: (Stretch & { label: string; round_id: number; group_key: string | null })[];
}

export interface FreeTime {
  users: Record<string, FreeTimeOf>;
  applicants: Record<string, FreeTimeOf>;
}

export interface ApplicantSummary {
  id: number;
  full_name: string;
  uid: string;
  email: string;
  phone: string;
  course: string;
  year: string;
  block: string | null;
  positions: string[];
  preferences: string[];              // the top 2 the coordinator set, in order
  status: ApplicationStatus;
  interview_at: string | null;
  created_at: string;
  reviews: number;
  rating: number | null;
  coordinator: PersonRef | null;
  rounds: RoundBrief[];
}

export interface MyApplicant extends ApplicantSummary {
  drive_id: number;
  drive_title: string;
}

export interface ApplicantNote {
  id: number;
  kind: "review" | "status" | "interview" | "hired" | "coordinator" | "round" | "preferences";
  rating: number | null;
  status: string | null;
  note: string | null;
  by: PersonRef;
  at: string;
}

export interface ApplicantDetail extends ApplicantSummary {
  drive_id: number;
  drive_title: string;
  answers: { id: string; label: string; value: string | string[] | null }[];
  interview_place: string | null;
  interviewer: PersonRef | null;
  proposal_id: number | null;
  notes: ApplicantNote[];
  can_hire: boolean;
  interview_rounds: InterviewRound[];
  can_assign_coordinator: boolean;
  can_schedule: boolean;
  can_change_status: boolean;
  can_select: boolean;
}

export interface PublicDrive {
  slug: string;
  title: string;
  intro: string | null;
  positions: string[];
  questions: HiringQuestion[];
  open: boolean;
  closes_at: string | null;
}

export interface PublicDriveCard {
  slug: string;
  title: string;
  positions: string[];
  closes_at: string | null;
}
