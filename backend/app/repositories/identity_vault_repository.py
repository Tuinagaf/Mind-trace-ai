"""Repository quản lý `identity_vault` với mã hóa mức trường (RULE mục 2.1)."""

from typing import Optional

from sqlalchemy.orm import Session

from app.core.encryption import decrypt_field, encrypt_field
from app.models.base import utc_now
from app.models.user import IdentityVault


class IdentityVaultRepository:
    @staticmethod
    def upsert_identity(
        db: Session,
        user_id: str,
        full_name: Optional[str] = None,
        email: Optional[str] = None,
        phone: Optional[str] = None,
        national_id: Optional[str] = None,
        date_of_birth: Optional[str] = None,
        address: Optional[str] = None,
    ) -> IdentityVault:
        vault = db.query(IdentityVault).filter(IdentityVault.user_id == user_id).first()
        now = utc_now()
        if not vault:
            vault = IdentityVault(user_id=user_id, created_at=now, updated_at=now)
            db.add(vault)

        if full_name is not None:
            vault.full_name_encrypted = encrypt_field(full_name)
        if email is not None:
            vault.email_encrypted = encrypt_field(email)
        if phone is not None:
            vault.phone_encrypted = encrypt_field(phone)
        if national_id is not None:
            vault.national_id_encrypted = encrypt_field(national_id)
        if date_of_birth is not None:
            vault.date_of_birth_encrypted = encrypt_field(date_of_birth)
        if address is not None:
            vault.address_encrypted = encrypt_field(address)
        vault.updated_at = now
        return vault

    @staticmethod
    def get_decrypted_identity(db: Session, user_id: str) -> Optional[dict]:
        vault = db.query(IdentityVault).filter(IdentityVault.user_id == user_id).first()
        if not vault:
            return None
        return {
            "user_id": vault.user_id,
            "full_name": decrypt_field(vault.full_name_encrypted),
            "email": decrypt_field(vault.email_encrypted),
            "phone": decrypt_field(vault.phone_encrypted),
            "national_id": decrypt_field(vault.national_id_encrypted),
            "date_of_birth": decrypt_field(vault.date_of_birth_encrypted),
            "address": decrypt_field(vault.address_encrypted),
        }
