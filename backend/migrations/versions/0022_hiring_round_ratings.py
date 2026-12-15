"""hiring: each interviewer's rating out of 10 and remarks, and one person in charge of pass or fail

Revision ID: 0022
Revises: 0021
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0022'
down_revision: str | None = '0021'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('hiring_interview_rounds', sa.Column('decider_id', sa.BigInteger(), sa.ForeignKey('users.id')))
    op.create_table(
        'hiring_round_ratings',
        sa.Column('id', sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column('round_id', sa.BigInteger(), sa.ForeignKey('hiring_interview_rounds.id'), nullable=False),
        sa.Column('user_id', sa.BigInteger(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('rating', sa.SmallInteger(), nullable=False),
        sa.Column('remarks', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint('rating BETWEEN 1 AND 10', name='hiring_round_ratings_rating_check'),
        sa.UniqueConstraint('round_id', 'user_id', name='hiring_round_ratings_one_each'),
    )


def downgrade() -> None:
    op.drop_table('hiring_round_ratings')
    op.drop_column('hiring_interview_rounds', 'decider_id')
