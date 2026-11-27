"""Phase 1: Privacy tables (identity_vault, user_consents, analytics_user_snapshots, refresh_tokens, device_tokens) và Composite Indexes.

Revision ID: 0001_phase1_privacy
Revises:
Create Date: 2026-11-20
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_phase1_privacy"
down_revision: Union[str, None] = "0000_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


INDEX_SPECS = [
    ("ix_questionnaire_questions_qid_order", "questionnaire_questions", ["questionnaire_id", "order"], False),
    ("ix_questionnaire_responses_user_created", "questionnaire_responses", ["user_id", "created_at"], False),
    ("ix_screening_results_user_created", "screening_results", ["user_id", "created_at"], False),
    ("ix_screening_results_user_code_created", "screening_results", ["user_id", "questionnaire_code", "created_at"], False),
    ("ix_emotion_checkins_user_created", "emotion_checkins", ["user_id", "created_at"], False),
    ("ix_journal_entries_user_created", "journal_entries", ["user_id", "created_at"], False),
    ("ix_ai_analyses_user_created", "ai_analyses", ["user_id", "created_at"], False),
    ("ix_ai_analyses_input_hash", "ai_analyses", ["input_text_hash"], False),
    ("ix_community_posts_flagged_created", "community_posts", ["is_flagged", "created_at"], False),
    ("ix_community_comments_post_created", "community_comments", ["post_id", "created_at"], False),
    ("uq_community_reaction_post_user", "community_reactions", ["post_id", "user_id"], True),
    ("ix_appointments_user_status_created", "appointments", ["user_id", "status", "created_at"], False),
    ("ix_appointments_pro_status", "appointments", ["professional_id", "status"], False),
    ("ix_conversations_user_updated", "conversations", ["user_id", "updated_at"], False),
    ("ix_messages_conv_created", "messages", ["conversation_id", "created_at"], False),
    ("ix_tarot_readings_user_created", "tarot_readings", ["user_id", "created_at"], False),
    ("ix_notifications_user_read_created", "notifications", ["user_id", "is_read", "created_at"], False),
    ("ix_audit_logs_user_created", "audit_logs", ["user_id", "created_at"], False),
]


def _existing_tables(bind) -> set[str]:
    return set(sa.inspect(bind).get_table_names())


def _existing_indexes(bind, table_name: str) -> set[str]:
    return {idx["name"] for idx in sa.inspect(bind).get_indexes(table_name)}


def _existing_columns(bind, table_name: str) -> set[str]:
    return {col["name"] for col in sa.inspect(bind).get_columns(table_name)}


def upgrade() -> None:
    bind = op.get_bind()
    tables = _existing_tables(bind)

    # 1. Tạo bảng identity_vault (mã hóa mức trường cho DI)
    if "identity_vault" not in tables:
        op.create_table(
            "identity_vault",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("full_name_encrypted", sa.Text(), nullable=True),
            sa.Column("email_encrypted", sa.Text(), nullable=True),
            sa.Column("phone_encrypted", sa.Text(), nullable=True),
            sa.Column("national_id_encrypted", sa.Text(), nullable=True),
            sa.Column("date_of_birth_encrypted", sa.Text(), nullable=True),
            sa.Column("address_encrypted", sa.Text(), nullable=True),
            sa.Column("key_version", sa.String(20), nullable=False, server_default="v1"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_identity_vault_user_id", "identity_vault", ["user_id"], unique=True)

    # 2. Tạo bảng user_consents (đồng ý tách biệt: service, analytics, ai_sharing)
    if "user_consents" not in tables:
        op.create_table(
            "user_consents",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("consent_type", sa.String(30), nullable=False),
            sa.Column("accepted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("policy_version", sa.String(32), nullable=False, server_default="2026-11-01"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.UniqueConstraint("user_id", "consent_type", name="uq_user_consent_type"),
        )
        op.create_index("ix_user_consents_user_type", "user_consents", ["user_id", "consent_type"])

    # 3. Tạo bảng analytics_user_snapshots (chỉ chứa dữ liệu giả danh PS, không có DI)
    if "analytics_user_snapshots" not in tables:
        op.create_table(
            "analytics_user_snapshots",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("subject_id", sa.String(64), nullable=False, unique=True),
            sa.Column("age_range", sa.String(20), nullable=True),
            sa.Column("province", sa.String(100), nullable=True),
            sa.Column("weekly_mood_average", sa.Float(), nullable=True),
            sa.Column("checkins_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("screening_severity_band", sa.String(30), nullable=True),
            sa.Column("journal_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("synced_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_analytics_snapshots_subject_id", "analytics_user_snapshots", ["subject_id"], unique=True)
        op.create_index("ix_analytics_snapshots_subject_synced", "analytics_user_snapshots", ["subject_id", "synced_at"])

    # 4. Tạo bảng refresh_tokens (token rotation & reuse detection)
    if "refresh_tokens" not in tables:
        op.create_table(
            "refresh_tokens",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("token_hash", sa.String(128), nullable=False, unique=True),
            sa.Column("family_id", sa.String(36), nullable=False),
            sa.Column("platform", sa.String(20), nullable=False, server_default="web"),
            sa.Column("is_revoked", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("replaced_by_id", sa.String(36), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_refresh_tokens_token_hash", "refresh_tokens", ["token_hash"], unique=True)
        op.create_index("ix_refresh_tokens_user_expires", "refresh_tokens", ["user_id", "expires_at"])
        op.create_index("ix_refresh_tokens_family", "refresh_tokens", ["family_id"])

    # 5. Tạo bảng device_tokens (push notification cho mobile)
    if "device_tokens" not in tables:
        op.create_table(
            "device_tokens",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("platform", sa.String(20), nullable=False),
            sa.Column("push_token", sa.String(512), nullable=False, unique=True),
            sa.Column("app_version", sa.String(50), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_device_tokens_user_active", "device_tokens", ["user_id", "is_active"])

    # 6. Bổ sung cột scheduled_at cho bảng appointments (nếu bảng tồn tại)
    if "appointments" in tables and "scheduled_at" not in _existing_columns(bind, "appointments"):
        with op.batch_alter_table("appointments") as batch_op:
            batch_op.add_column(sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=True))

    # 7. Bổ sung toàn bộ Composite Indexes cho các bảng hiện có
    for idx_name, table_name, cols, is_unique in INDEX_SPECS:
        if table_name in tables and idx_name not in _existing_indexes(bind, table_name):
            op.create_index(idx_name, table_name, cols, unique=is_unique)


def downgrade() -> None:
    bind = op.get_bind()
    tables = _existing_tables(bind)

    for idx_name, table_name, _cols, _is_unique in reversed(INDEX_SPECS):
        if table_name in tables and idx_name in _existing_indexes(bind, table_name):
            op.drop_index(idx_name, table_name=table_name)

    if "appointments" in tables and "scheduled_at" in _existing_columns(bind, "appointments"):
        with op.batch_alter_table("appointments") as batch_op:
            batch_op.drop_column("scheduled_at")

    for tbl in ["device_tokens", "refresh_tokens", "analytics_user_snapshots", "user_consents", "identity_vault"]:
        if tbl in tables:
            op.drop_table(tbl)
