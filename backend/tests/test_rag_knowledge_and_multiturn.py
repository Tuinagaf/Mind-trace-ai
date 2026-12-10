"""Tests for P1: Knowledge Base RAG (`knowledge_articles`) & native Gemini multi-turn `contents`."""

import uuid
from datetime import datetime, timezone

import httpx
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.companion import ChatSession, Conversation, DailyMood, Message, UserMemory
from app.models.knowledge import KnowledgeArticle
from app.repositories.consent_repository import ConsentRepository
from app.repositories.user_repository import UserRepository
from app.core.encryption import encrypt_field

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_consented_user(prefix: str, full_name: str = "Nguyễn Minh Anh"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=full_name,
            is_verified=True,
        )
        ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_knowledge_rag_retrieves_only_published_articles_and_handles_vietnamese_accents():
    from app.services.knowledge_rag import retrieve_relevant_knowledge

    slug_suffix = uuid.uuid4().hex[:8]
    db = SessionLocal()
    try:
        draft_sleep = KnowledgeArticle(
            slug=f"draft-sleep-{slug_suffix}",
            title="Bản nháp mất ngủ tuyệt mật",
            body="Nội dung nháp về mất ngủ và giấc ngủ không được phép đưa vào AI.",
            status="draft",
            created_at=datetime.now(timezone.utc),
        )
        pub_sleep = KnowledgeArticle(
            slug=f"pub-sleep-hygiene-{slug_suffix}",
            title="Vệ sinh giấc ngủ và kỹ thuật thở 4-7-8",
            body=(
                "Đoạn mở đầu giới thiệu chung về nhịp sinh học.\n\n"
                "Khi bị mất ngủ hoặc khó ngủ kéo dài, hãy tắt màn hình xanh 45 phút trước giờ ngủ, "
                "giữ phòng tối yên tĩnh và thực hành thở chậm 4-7-8 để hạ nhịp tim."
            ),
            status="published",
            published_at=datetime.now(timezone.utc),
            created_at=datetime.now(timezone.utc),
        )
        pub_finance = KnowledgeArticle(
            slug=f"pub-finance-tips-{slug_suffix}",
            title="Quản lý chi tiêu cá nhân hằng tháng",
            body="Lập ngân sách thu chi giúp giảm bớt áp lực tài chính cuối tháng.",
            status="published",
            published_at=datetime.now(timezone.utc),
            created_at=datetime.now(timezone.utc),
        )
        db.add_all([draft_sleep, pub_sleep, pub_finance])
        db.commit()

        # Truy vấn có dấu tiếng Việt
        hits = retrieve_relevant_knowledge(
            db,
            query_text="Dạo này mình bị mất ngủ và khó ngủ quá",
            limit=3,
        )
        slugs = [h["slug"] for h in hits]
        assert f"pub-sleep-hygiene-{slug_suffix}" in slugs
        assert f"draft-sleep-{slug_suffix}" not in slugs
        assert hits[0]["slug"] == f"pub-sleep-hygiene-{slug_suffix}"
        assert "4-7-8" in hits[0]["excerpt"] or "mất ngủ" in hits[0]["excerpt"].lower()

        # Truy vấn không dấu tiếng Việt vẫn khớp chính xác
        hits_no_accent = retrieve_relevant_knowledge(
            db,
            query_text="minh bi mat ngu va kho ngu",
            limit=3,
        )
        assert hits_no_accent
        assert hits_no_accent[0]["slug"] == f"pub-sleep-hygiene-{slug_suffix}"
    finally:
        db.close()


def test_build_context_injects_knowledge_articles_and_trims_within_token_budget():
    from app.services.context_builder import build_context

    uid, _ = _make_consented_user("rag_ctx")
    now = datetime.now(timezone.utc)
    slug_suffix = uuid.uuid4().hex[:8]
    db = SessionLocal()
    try:
        db.add(
            KnowledgeArticle(
                slug=f"rag-breathing-{slug_suffix}",
                title="Bài tập thở hộp giảm căng thẳng tức thì",
                body="Hít vào 4 giây, giữ 4 giây, thở ra 4 giây, giữ 4 giây để dịu hệ thần kinh khi căng thẳng.",
                status="published",
                published_at=now,
                created_at=now,
            )
        )
        db.add(
            DailyMood(
                user_id=uid,
                day=now.date(),
                score=-0.3,
                label=2,
                session_count=1,
                topics=["work"],
            )
        )
        db.add(
            UserMemory(
                user_id=uid,
                content=encrypt_field("Người dùng thích các bài tập thở ngắn."),
                created_at=now,
                updated_at=now,
            )
        )
        sid = str(uuid.uuid4())
        db.add(ChatSession(id=sid, user_id=uid, title="Căng thẳng", mode="counsel", status="open", started_at=now))
        db.add(Conversation(id=sid, user_id=uid, title="Căng thẳng"))
        db.commit()

        ctx = build_context(
            db,
            user_id=uid,
            session_id=sid,
            token_budget=3000,
            query_text="Mình đang rất căng thẳng, có bài tập thở hộp nào không?",
        )
        assert ctx["knowledge_snippets"]
        assert any(s["slug"] == f"rag-breathing-{slug_suffix}" for s in ctx["knowledge_snippets"])
        assert "[Kiến thức tham khảo đã kiểm duyệt]" in ctx["text"]
        assert "[Kiến thức tham khảo đã kiểm duyệt]" in ctx["background_text"]
        assert ctx["estimated_tokens"] <= 3000

        # Ngân sách cực nhỏ vẫn giữ được daily_mood và không vượt ngân sách nếu cắt được snippets
        ctx_tight = build_context(
            db,
            user_id=uid,
            session_id=sid,
            token_budget=120,
            query_text="Mình đang rất căng thẳng, có bài tập thở hộp nào không?",
        )
        assert len(ctx_tight["daily_moods"]) == 1
        assert len(ctx_tight["memories"]) == 1
    finally:
        db.close()


def test_build_gemini_request_body_creates_valid_multiturn_contents_array():
    from app.services.ai_provider import build_gemini_request_body

    history = [
        {"role": "model", "text": "Lượt mở đầu lỗi vai trò cần loại bỏ"},
        {"role": "user", "text": "Chào trợ lý, hôm nay mình hơi áp lực."},
        {"role": "user", "text": "Công việc dồn dập quá."},
        {"role": "model", "text": "Mình nghe bạn đây, điều gì khiến bạn thấy nặng nhất?"},
    ]
    body = build_gemini_request_body(
        system_prompt="System prompt chuẩn.",
        context="[Kiến thức tham khảo đã kiểm duyệt]\n- [Thở hộp]: Hít thở 4-4-4-4.",
        user_message="Mình khó ngủ mấy đêm nay rồi.",
        history=history,
        max_output_tokens=512,
    )

    sys_parts = body["systemInstruction"]["parts"]
    assert len(sys_parts) == 2
    assert "System prompt chuẩn." in sys_parts[0]["text"]
    assert "Thở hộp" in sys_parts[1]["text"]

    contents = body["contents"]
    # Lượt model đầu bị loại, 2 lượt user liên tiếp được gộp -> [user, model, user]
    assert [c["role"] for c in contents] == ["user", "model", "user"]
    assert "hơi áp lực" in contents[0]["parts"][0]["text"]
    assert "Công việc dồn dập" in contents[0]["parts"][0]["text"]
    assert "nặng nhất" in contents[1]["parts"][0]["text"]
    assert contents[2]["parts"][0]["text"] == "Mình khó ngủ mấy đêm nay rồi."
    assert body["generationConfig"]["maxOutputTokens"] == 512


def test_counsel_chat_e2e_sends_knowledge_rag_and_multiturn_history_to_gemini(monkeypatch):
    from app.services.ai_provider import reset_shared_gemini_key_pools

    reset_shared_gemini_key_pools()
    uid, headers = _make_consented_user("rag_e2e", full_name="Trần Quốc Bảo")
    slug_suffix = uuid.uuid4().hex[:8]
    now = datetime.now(timezone.utc)

    db = SessionLocal()
    try:
        db.add(
            KnowledgeArticle(
                slug=f"e2e-grounding-{slug_suffix}",
                title="Kỹ thuật tiếp đất 5-4-3-2-1 cho cơn lo âu",
                body="Khi lo âu dâng cao, hãy gọi tên 5 vật nhìn thấy, 4 vật chạm được, 3 âm thanh nghe thấy.",
                status="published",
                published_at=now,
                created_at=now,
            )
        )
        db.commit()
    finally:
        db.close()

    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", True)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "FAKE_E2E_RAG_KEY_123")
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", "")

    captured_payloads = []

    class _FakeResp:
        status_code = 200

        def __init__(self, text: str):
            self._text = text

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": self._text}]}}]}

    real_post = httpx.Client.post

    def _fake_post(self, url, *args, **kwargs):
        if ":generateContent" in str(url):
            captured_payloads.append(kwargs.get("json"))
            turn_idx = len(captured_payloads)
            return _FakeResp(f"Phản hồi đồng cảm lượt {turn_idx}.")
        return real_post(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.Client, "post", _fake_post)

    r_sess = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r_sess.status_code == 201
    sid = r_sess.json()["data"]["id"]

    # Lượt 1
    r1 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Chào bạn, mình tên Trần Quốc Bảo, dạo này hay bị lo âu."},
    )
    assert r1.status_code in (200, 201)

    # Lượt 2 — phải gửi multi-turn contents [user, model, user] + kiến thức 5-4-3-2-1 + không lộ tên thật
    r2 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Có kỹ thuật tiếp đất nào giúp dịu cơn lo âu ngay không?"},
    )
    assert r2.status_code in (200, 201)
    assert len(captured_payloads) == 2

    second_body = captured_payloads[1]
    contents = second_body["contents"]
    assert [c["role"] for c in contents] == ["user", "model", "user"]
    assert "Phản hồi đồng cảm lượt 1." in contents[1]["parts"][0]["text"]
    assert "tiếp đất" in contents[2]["parts"][0]["text"]

    # Tên thật phải bị ẩn trong toàn bộ payload gửi tới Gemini
    full_payload_str = str(second_body)
    assert "Trần Quốc Bảo" not in full_payload_str
    # Kiến thức đã xuất bản phải được tiêm vào systemInstruction
    sys_text = " ".join(p["text"] for p in second_body["systemInstruction"]["parts"])
    assert "5-4-3-2-1" in sys_text
