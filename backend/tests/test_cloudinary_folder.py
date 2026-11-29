"""TDD tests for CLOUDINARY_FOLDER configuration and ImageStorage.delete(ref) using mocked HTTP (no network)."""

from app.core.config import settings
from app.services.image_storage import CloudinaryImageStorage, LocalImageStorage, get_image_storage


def test_cloudinary_save_uses_configured_folder_and_defaults_to_ai_mind_trace(monkeypatch):
    """Upload gửi tham số folder = CLOUDINARY_FOLDER; mặc định 'AI_MIND_TRACE' nếu thiếu biến."""
    captured_posts: list[dict] = []

    class _FakeResp:
        def __init__(self, payload: dict):
            self._payload = payload
            self.status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, data=None, files=None):
            captured_posts.append({"url": url, "data": dict(data or {})})
            folder = (data or {}).get("folder", "")
            pid = (data or {}).get("public_id", "mockid")
            return _FakeResp({"public_id": f"{folder}/{pid}"})

    monkeypatch.setattr("app.services.image_storage.httpx.Client", _FakeClient)
    monkeypatch.setattr(settings, "IMAGE_STORAGE", "cloudinary")
    monkeypatch.setattr(settings, "CLOUDINARY_CLOUD_NAME", "mock_cloud")
    monkeypatch.setattr(settings, "CLOUDINARY_API_KEY", "mock_key")
    monkeypatch.setattr(settings, "CLOUDINARY_API_SECRET", "mock_secret")

    # 1) Thiếu/rỗng CLOUDINARY_FOLDER -> mặc định "AI_MIND_TRACE"
    monkeypatch.setattr(settings, "CLOUDINARY_FOLDER", "")
    st_default = get_image_storage()
    assert isinstance(st_default, CloudinaryImageStorage)
    ref1 = st_default.save(b"\x89PNG\r\n\x1a\n", ".png")
    assert captured_posts[-1]["data"]["folder"] == "AI_MIND_TRACE"
    assert ref1.startswith("cld:AI_MIND_TRACE/")

    # 2) Có CLOUDINARY_FOLDER tùy chỉnh -> dùng đúng giá trị đó
    monkeypatch.setattr(settings, "CLOUDINARY_FOLDER", "CUSTOM_FOLDER")
    st_custom = get_image_storage()
    ref2 = st_custom.save(b"\x89PNG\r\n\x1a\n", ".png")
    assert captured_posts[-1]["data"]["folder"] == "CUSTOM_FOLDER"
    assert ref2.startswith("cld:CUSTOM_FOLDER/")


def test_image_storage_delete_local_and_cloudinary_mock(tmp_path, monkeypatch):
    """LocalImageStorage.delete và CloudinaryImageStorage.delete(ref) hoạt động đúng (mock HTTP)."""
    # 1) Local delete
    local = LocalImageStorage(str(tmp_path))
    local_ref = local.save(b"abc", ".png")
    assert local.read(local_ref) == b"abc"
    assert local.delete(local_ref) is True
    assert local.delete(local_ref) is False

    # 2) Cloudinary delete (mock /image/destroy)
    destroy_calls: list[dict] = []

    class _FakeResp:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"result": "ok"}

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, data=None, files=None):
            destroy_calls.append({"url": url, "data": dict(data or {})})
            return _FakeResp()

    monkeypatch.setattr("app.services.image_storage.httpx.Client", _FakeClient)
    cld = CloudinaryImageStorage("mock_cloud", "mock_key", "mock_secret", folder="AI_MIND_TRACE")
    deleted = cld.delete("cld:AI_MIND_TRACE/sample123.png")
    assert deleted is True
    assert len(destroy_calls) == 1
    assert destroy_calls[0]["url"].endswith("/image/destroy")
    assert destroy_calls[0]["data"]["public_id"] == "AI_MIND_TRACE/sample123"
