"""hiring: forms the leaders design, a public apply link, applicant cards with reviews and interviews

Revision ID: 0018
Revises: 0017
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import INET, JSONB

revision: str = '0018'
down_revision: str | None = '0017'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DRIVE_STATUSES = ("draft", "open", "closed")
APPLICATION_STATUSES = ("applied", "shortlisted", "interview", "selected", "rejected", "hired")
NOTE_KINDS = ("review", "status", "interview", "hired")


def _id():
    return sa.Column('id', sa.BigInteger(), sa.Identity(always=True), primary_key=True)


def _now(name):
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False)


def upgrade() -> None:
    op.create_table('hiring_drives', _id(),
    sa.Column('title', sa.Text(), nullable=False),
    sa.Column('slug', sa.Text(), nullable=False, unique=True),
    sa.Column('intro', sa.Text()),
    sa.Column('positions', JSONB(), server_default='[]', nullable=False),
    sa.Column('questions', JSONB(), server_default='[]', nullable=False),
    sa.Column('status', sa.Text(), server_default='draft', nullable=False),
    sa.Column('closes_at', sa.DateTime(timezone=True)),
    sa.Column('created_by', sa.BigInteger(), sa.ForeignKey('users.id'), nullable=False),
    _now('created_at'), _now('updated_at'),
    sa.Column('deleted_at', sa.DateTime(timezone=True)),
    sa.CheckConstraint(f"status IN {DRIVE_STATUSES}", name='hiring_drives_status_check'))

    op.create_table('hiring_applications', _id(),
    sa.Column('drive_id', sa.BigInteger(), sa.ForeignKey('hiring_drives.id'), nullable=False),
    sa.Column('full_name', sa.Text(), nullable=False),
    sa.Column('uid', sa.Text(), nullable=False),
    sa.Column('email', sa.Text(), nullable=False),
    sa.Column('phone', sa.Text(), nullable=False),
    sa.Column('course', sa.Text(), nullable=False),
    sa.Column('year', sa.Text(), nullable=False),
    sa.Column('positions', JSONB(), server_default='[]', nullable=False),
    sa.Column('answers', JSONB(), server_default='[]', nullable=False),
    sa.Column('status', sa.Text(), server_default='applied', nullable=False),
    sa.Column('interview_at', sa.DateTime(timezone=True)),
    sa.Column('interview_place', sa.Text()),
    sa.Column('interviewer_id', sa.BigInteger(), sa.ForeignKey('users.id')),
    sa.Column('proposal_id', sa.BigInteger(), sa.ForeignKey('member_proposals.id')),
    sa.Column('ip', INET()),
    _now('created_at'), _now('updated_at'),
    sa.CheckConstraint(f"status IN {APPLICATION_STATUSES}", name='hiring_applications_status_check'))
    op.create_index('ix_hiring_applications_drive_id', 'hiring_applications', ['drive_id'])
    # One application per student per drive, by email and by UID.
    op.execute("CREATE UNIQUE INDEX hiring_applications_email_key ON hiring_applications (drive_id, lower(email))")
    op.execute("CREATE UNIQUE INDEX hiring_applications_uid_key ON hiring_applications (drive_id, upper(uid))")

    op.create_table('hiring_application_notes', _id(),
    sa.Column('application_id', sa.BigInteger(), sa.ForeignKey('hiring_applications.id'), nullable=False),
    sa.Column('kind', sa.Text(), nullable=False),
    sa.Column('rating', sa.Integer()),
    sa.Column('status', sa.Text()),
    sa.Column('note', sa.Text()),
    sa.Column('by', sa.BigInteger(), sa.ForeignKey('users.id'), nullable=False),
    _now('at'),
    sa.CheckConstraint(f"kind IN {NOTE_KINDS}", name='hiring_application_notes_kind_check'),
    sa.CheckConstraint("rating IS NULL OR rating BETWEEN 1 AND 5", name='hiring_application_notes_rating_check'))
    op.create_index('ix_hiring_application_notes_application_id', 'hiring_application_notes', ['application_id'])


def downgrade() -> None:
    op.drop_table('hiring_application_notes')
    op.drop_table('hiring_applications')
    op.drop_table('hiring_drives')
