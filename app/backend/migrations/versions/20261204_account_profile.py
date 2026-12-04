"""add nickname fields to users

Revision ID: 20261204_profile
Revises: a9fe32a254a7
Create Date: 2026-12-04
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '20261204_profile'
down_revision: Union[str, Sequence[str], None] = 'a9fe32a254a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('nickname', sa.String(length=40), nullable=True))
    op.add_column('users', sa.Column('nickname_updated_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'nickname_updated_at')
    op.drop_column('users', 'nickname')
