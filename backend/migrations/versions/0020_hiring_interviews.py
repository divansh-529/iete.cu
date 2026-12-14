"""hiring: an interview coordinator for each applicant, two interview rounds, and free time to match

Revision ID: 0020
Revises: 0019
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0020'
down_revision: str | None = '0019'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_KINDS = "('review', 'status', 'interview', 'hired')"
NEW_KINDS = "('review', 'status', 'interview', 'hired', 'coordinator', 'round')"


def upgrade() -> None:
    op.add_column('hiring_applications', sa.Column('coordinator_id', sa.BigInteger(), sa.ForeignKey('users.id')))
    op.create_index('ix_hiring_applications_coordinator_id', 'hiring_applications', ['coordinator_id'])
    op.drop_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', type_='check')
    op.create_check_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', f"kind IN {NEW_KINDS}")

    op.create_table(
        'hiring_interview_rounds',
        sa.Column('id', sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column('application_id', sa.BigInteger(), sa.ForeignKey('hiring_applications.id'), nullable=False),
        sa.Column('round', sa.SmallInteger(), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('place', sa.Text(), nullable=False),
        sa.Column('panel', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('status', sa.Text(), server_default='scheduled', nullable=False),
        sa.Column('result_note', sa.Text()),
        sa.Column('scheduled_by', sa.BigInteger(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('decided_by', sa.BigInteger(), sa.ForeignKey('users.id')),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('scheduled', 'passed', 'failed', 'cancelled')", name='hiring_rounds_status_check'),
        sa.CheckConstraint('round IN (1, 2)', name='hiring_rounds_round_check'),
        sa.CheckConstraint('ends_at > starts_at', name='hiring_rounds_times_check'),
    )
    op.create_index('ix_hiring_interview_rounds_application_id', 'hiring_interview_rounds', ['application_id'])
    op.create_index('ix_hiring_interview_rounds_starts_at', 'hiring_interview_rounds', ['starts_at'])
    op.create_index('hiring_rounds_one_live', 'hiring_interview_rounds', ['application_id', 'round'], unique=True,
                    postgresql_where=sa.text("status <> 'cancelled'"))

    op.create_table(
        'hiring_free_slots',
        sa.Column('id', sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column('user_id', sa.BigInteger(), sa.ForeignKey('users.id')),
        sa.Column('application_id', sa.BigInteger(), sa.ForeignKey('hiring_applications.id')),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('added_by', sa.BigInteger(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint('(user_id IS NULL) <> (application_id IS NULL)', name='hiring_free_slots_owner_check'),
        sa.CheckConstraint('ends_at > starts_at', name='hiring_free_slots_times_check'),
    )
    op.create_index('ix_hiring_free_slots_user_id', 'hiring_free_slots', ['user_id'])
    op.create_index('ix_hiring_free_slots_application_id', 'hiring_free_slots', ['application_id'])


def downgrade() -> None:
    op.drop_table('hiring_free_slots')
    op.drop_table('hiring_interview_rounds')
    op.execute("DELETE FROM hiring_application_notes WHERE kind IN ('coordinator', 'round')")
    op.drop_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', type_='check')
    op.create_check_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', f"kind IN {OLD_KINDS}")
    op.drop_index('ix_hiring_applications_coordinator_id', 'hiring_applications')
    op.drop_column('hiring_applications', 'coordinator_id')
