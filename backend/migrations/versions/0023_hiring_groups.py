"""hiring: several students interviewed together, as rounds that share a group key

Revision ID: 0023
Revises: 0022
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0023'
down_revision: str | None = '0022'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('hiring_interview_rounds', sa.Column('group_key', sa.Text()))
    op.create_index('ix_hiring_interview_rounds_group_key', 'hiring_interview_rounds', ['group_key'])


def downgrade() -> None:
    op.drop_index('ix_hiring_interview_rounds_group_key', 'hiring_interview_rounds')
    op.drop_column('hiring_interview_rounds', 'group_key')
