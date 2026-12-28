"""hiring: top 2 preferences, and hiring access the Chairperson gives

Only adds: the answers and positions students gave are not touched.

Revision ID: 0025
Revises: 0024
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = '0025'
down_revision: str | None = '0024'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_KINDS = "('review', 'status', 'interview', 'hired', 'coordinator', 'round')"
NEW_KINDS = "('review', 'status', 'interview', 'hired', 'coordinator', 'round', 'preferences')"


def upgrade() -> None:
    op.add_column('hiring_applications', sa.Column('preferences', JSONB, server_default='[]', nullable=False))
    op.drop_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', type_='check')
    op.create_check_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', f"kind IN {NEW_KINDS}")
    op.create_table(
        'hiring_managers',
        sa.Column('user_id', sa.BigInteger, sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('granted_by', sa.BigInteger, sa.ForeignKey('users.id'), nullable=False),
        sa.Column('granted_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('hiring_managers')
    op.execute("DELETE FROM hiring_application_notes WHERE kind = 'preferences'")
    op.drop_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', type_='check')
    op.create_check_constraint('hiring_application_notes_kind_check', 'hiring_application_notes', f"kind IN {OLD_KINDS}")
    op.drop_column('hiring_applications', 'preferences')
