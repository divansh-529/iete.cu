"""Imports every model module so Base.metadata is complete (used by Alembic and tests)."""
from app.audit.models import AuditEvent  # noqa: F401
from app.auth.models import LoginAttempt, UserSession  # noqa: F401
from app.documents.models import Document, DocumentReview, DocumentVersion, Folder  # noqa: F401
from app.events.models import (Event, EventChecklistItem, EventDepartment, EventMilestone,  # noqa: F401
                               EventStatusHistory, EventTeamMember)
from app.finance.models import (FinAccount, FinAppeal, FinAppealComment, FinAttachment, FinReconciliation, FinTransaction,  # noqa: F401
                                Membership, MembershipCategory)
from app.hiring.models import Application, ApplicationNote, FreeSlot, HiringDrive, HiringManager, InterviewRound, RoundRating  # noqa: F401
from app.members.models import MemberProposal  # noqa: F401
from app.notifications.models import Notification, PushSubscription  # noqa: F401
from app.scores.models import ScoreCard, ScoreEntry, ScoreRound  # noqa: F401
from app.org.models import (Department, DepartmentMembership, MemberProfile, Position,  # noqa: F401
                            PositionAssignment, Term)
from app.permissions.models import Grant, Permission, PermissionAudit, Role, RolePermission  # noqa: F401
from app.settings.models import Setting  # noqa: F401
from app.tracker.models import TrackedDocument, TrackerStep, TrackerUpdate  # noqa: F401
from app.tasks.models import (Task, TaskAssignee, TaskComment, TaskDependency,  # noqa: F401
                              TaskStatusHistory, TaskSubmission)
from app.users.models import InviteToken, User  # noqa: F401
