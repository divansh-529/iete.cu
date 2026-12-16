"""hiring: the Chairperson deletes applications

Revision ID: 0024
Revises: 0023
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0024'
down_revision: str | None = '0023'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


KEYS = (('hiring_applications_email_key', 'lower(email)'), ('hiring_applications_uid_key', 'upper(uid)'))


def upgrade() -> None:
    op.add_column('hiring_applications', sa.Column('deleted_at', sa.DateTime(timezone=True)))
    for name, column in KEYS:               # a student whose application was deleted can apply again
        op.drop_index(name, 'hiring_applications')
        op.execute(f"CREATE UNIQUE INDEX {name} ON hiring_applications (drive_id, {column}) WHERE deleted_at IS NULL")


def downgrade() -> None:
    for name, column in KEYS:
        op.drop_index(name, 'hiring_applications')
        op.execute(f"CREATE UNIQUE INDEX {name} ON hiring_applications (drive_id, {column})")
    op.drop_column('hiring_applications', 'deleted_at')
