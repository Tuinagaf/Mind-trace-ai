"""Image storage abstraction for community uploads: LocalImageStorage (default) and CloudinaryImageStorage."""

from __future__ import annotations

import hashlib
import logging
import time
import uuid
from abc import ABC, abstractmethod
from pathlib import Path

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

DEFAULT_CLOUDINARY_FOLDER = "AI_MIND_TRACE"
CLOUDINARY_TIMEOUT_SECONDS = 15.0


class ImageStorage(ABC):
    """Interface lưu, đọc và xóa bytes ảnh cộng đồng chỉ thông qua ref (không lưu URL chứa khóa)."""

    @abstractmethod
    def save(self, data: bytes, ext: str) -> str:
        """Lưu bytes ảnh và trả về ref an toàn để ghi DB."""

    @abstractmethod
    def read(self, ref: str) -> bytes:
        """Đọc bytes ảnh từ ref; ném FileNotFoundError nếu không tìm thấy."""

    @abstractmethod
    def delete(self, ref: str) -> bool:
        """Xóa ảnh theo ref; trả True nếu đã xóa, False nếu không tồn tại."""


class LocalImageStorage(ImageStorage):
    def __init__(self, base_dir: str) -> None:
        self._base_dir = Path(base_dir)

    def save(self, data: bytes, ext: str) -> str:
        self._base_dir.mkdir(parents=True, exist_ok=True)
        safe_name = f"{uuid.uuid4().hex}{ext}"
        dest = self._base_dir / safe_name
        dest.write_bytes(data)
        return safe_name

    def read(self, ref: str) -> bytes:
        base_resolved = self._base_dir.resolve()
        file_path = (base_resolved / Path(ref).name).resolve()
        if not file_path.is_file() or not str(file_path).startswith(str(base_resolved)):
            raise FileNotFoundError("Không tìm thấy tệp ảnh cục bộ.")
        return file_path.read_bytes()

    def delete(self, ref: str) -> bool:
        base_resolved = self._base_dir.resolve()
        file_path = (base_resolved / Path(ref).name).resolve()
        if not file_path.is_file() or not str(file_path).startswith(str(base_resolved)):
            return False
        file_path.unlink()
        return True


class CloudinaryImageStorage(ImageStorage):
    """Lưu ảnh lên Cloudinary qua HTTPS REST; chỉ lưu ref `cld:<public_id><ext>`, tải bytes phía server khi GET."""

    def __init__(
        self,
        cloud_name: str,
        api_key: str,
        api_secret: str,
        folder: str = DEFAULT_CLOUDINARY_FOLDER,
    ) -> None:
        self._cloud_name = cloud_name
        self._api_key = api_key
        self._api_secret = api_secret
        self._folder = (folder or "").strip().strip("/") or DEFAULT_CLOUDINARY_FOLDER

    def _sign(self, params: dict[str, str]) -> str:
        canonical = "&".join(f"{k}={params[k]}" for k in sorted(params.keys()))
        return hashlib.sha1(f"{canonical}{self._api_secret}".encode("utf-8")).hexdigest()

    def save(self, data: bytes, ext: str) -> str:
        ts = str(int(time.time()))
        public_id_leaf = uuid.uuid4().hex
        sign_params = {
            "folder": self._folder,
            "public_id": public_id_leaf,
            "timestamp": ts,
        }
        signature = self._sign(sign_params)
        upload_url = f"https://api.cloudinary.com/v1_1/{self._cloud_name}/image/upload"

        with httpx.Client(timeout=CLOUDINARY_TIMEOUT_SECONDS) as client:
            resp = client.post(
                upload_url,
                data={
                    "api_key": self._api_key,
                    "timestamp": ts,
                    "folder": self._folder,
                    "public_id": public_id_leaf,
                    "signature": signature,
                },
                files={"file": (f"{public_id_leaf}{ext}", data)},
            )
            resp.raise_for_status()
            body = resp.json()

        public_id = str(body.get("public_id") or f"{self._folder}/{public_id_leaf}")
        out_ext = ".jpg" if ext.lower() == ".heic" else ext
        return f"cld:{public_id}{out_ext}"

    def read(self, ref: str) -> bytes:
        if not ref.startswith("cld:"):
            raise FileNotFoundError("Ref không thuộc Cloudinary.")
        asset_path = ref[4:].lstrip("/")
        if not asset_path or ".." in asset_path:
            raise FileNotFoundError("Ref ảnh không hợp lệ.")
        secure_url = f"https://res.cloudinary.com/{self._cloud_name}/image/upload/{asset_path}"
        with httpx.Client(timeout=CLOUDINARY_TIMEOUT_SECONDS) as client:
            resp = client.get(secure_url)
            if resp.status_code == 404:
                raise FileNotFoundError("Không tìm thấy ảnh trên Cloudinary.")
            resp.raise_for_status()
            return resp.content

    def delete(self, ref: str) -> bool:
        if not ref.startswith("cld:"):
            return False
        asset_path = ref[4:].lstrip("/")
        if not asset_path or ".." in asset_path:
            return False
        public_id = asset_path.rsplit(".", 1)[0] if "." in asset_path else asset_path
        ts = str(int(time.time()))
        sign_params = {
            "invalidate": "true",
            "public_id": public_id,
            "timestamp": ts,
        }
        signature = self._sign(sign_params)
        destroy_url = f"https://api.cloudinary.com/v1_1/{self._cloud_name}/image/destroy"
        with httpx.Client(timeout=CLOUDINARY_TIMEOUT_SECONDS) as client:
            resp = client.post(
                destroy_url,
                data={
                    "api_key": self._api_key,
                    "invalidate": "true",
                    "public_id": public_id,
                    "timestamp": ts,
                    "signature": signature,
                },
            )
            resp.raise_for_status()
            body = resp.json()
        return str(body.get("result", "")).lower() == "ok"


def _is_configured_value(raw: str | None) -> bool:
    val = (raw or "").strip()
    if not val:
        return False
    if val.startswith("<") and val.endswith(">"):
        return False
    return True


def get_image_storage() -> ImageStorage:
    """Trả CloudinaryImageStorage chỉ khi IMAGE_STORAGE=cloudinary VÀ đủ 3 biến cấu hình; ngược lại fallback local."""
    mode = (settings.IMAGE_STORAGE or "local").strip().lower()
    if mode == "cloudinary":
        cloud_name = (settings.CLOUDINARY_CLOUD_NAME or "").strip()
        api_key = (settings.CLOUDINARY_API_KEY or "").strip()
        api_secret = (settings.CLOUDINARY_API_SECRET or "").strip()
        folder = (settings.CLOUDINARY_FOLDER or "").strip() or DEFAULT_CLOUDINARY_FOLDER
        if (
            _is_configured_value(cloud_name)
            and _is_configured_value(api_key)
            and _is_configured_value(api_secret)
        ):
            return CloudinaryImageStorage(
                cloud_name=cloud_name,
                api_key=api_key,
                api_secret=api_secret,
                folder=folder,
            )
        logger.warning(
            "IMAGE_STORAGE=cloudinary nhưng thiếu cấu hình Cloudinary "
            "(CLOUDINARY_CLOUD_NAME/CLOUDINARY_API_KEY/CLOUDINARY_API_SECRET); "
            "chuyển về chế độ lưu cục bộ (LocalImageStorage)."
        )
    return LocalImageStorage(settings.COMMUNITY_UPLOAD_DIR)


MAX_IMAGE_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB (hỗ trợ ảnh gốc iPhone/Android)


def detect_image_magic(data: bytes) -> tuple[str, str] | None:
    """Nhận diện định dạng ảnh hợp lệ từ magic bytes (JPG/PNG/WEBP/HEIC)."""
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp", "image/webp"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brand = data[8:12].lower()
        if brand in (b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"):
            return ".heic", "image/heic"
    return None


async def save_uploaded_image_url(
    file,
    *,
    label: str = "ảnh",
    max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
) -> str:
    """Đọc giới hạn dung lượng, kiểm magic bytes và lưu ảnh qua ImageStorage, trả về URL phục vụ."""
    from app.core.exceptions import AppException, ErrorCode

    raw = await file.read(max_bytes + 1)
    if not raw:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message=f"Tệp {label} trống.")
    if len(raw) > max_bytes:
        max_mb = max(1, max_bytes // (1024 * 1024))
        raise AppException(
            status_code=413,
            code=ErrorCode.VALIDATION_ERROR,
            message=f"{label.capitalize()} không được vượt quá {max_mb}MB.",
        )
    detected = detect_image_magic(raw)
    if detected is None:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message=f"Chỉ hỗ trợ {label} định dạng JPG, PNG, WEBP hoặc HEIC hợp lệ.",
        )
    ext, _ = detected
    stored_ref = get_image_storage().save(raw, ext=ext)
    return stored_ref if stored_ref.startswith(("https://", "http://")) else f"/api/v1/me/profile/avatar/{stored_ref}"
