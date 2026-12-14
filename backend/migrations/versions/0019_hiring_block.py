"""hiring: every application asks for the applicant's current academic block

Revision ID: 0019
Revises: 0018
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0019'
down_revision: str | None = '0018'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Empty for applications sent before the form asked for it.
    op.add_column('hiring_applications', sa.Column('block', sa.Text()))


def downgrade() -> None:
    op.drop_column('hiring_applications', 'block')
