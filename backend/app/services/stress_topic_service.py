"""Dynamic user-data stress topic extraction & relief reduction service.

Extracts real stressor domains from user Companion chat messages, check-ins, journals,
and AI analyses — and dynamically reduces a stressor's intensity when the user expresses
relief or resolution about that topic during Companion chat (e.g. "mình không còn căng thẳng
chuyện công việc nữa", "hết lo thi cử rồi").
"""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.encryption import decrypt_field
from app.models.wellness import (
    AIAnalysis,
    EmotionCheckin,
    JournalEntry,
    UserStressTopicEvent,
)

STRESS_TOPIC_CATALOG: Dict[str, Dict[str, Any]] = {
    "work": {
        "label_vi": "Công việc & Hiệu suất",
        "keywords": (
            "công việc", "deadline", "sếp", "đồng nghiệp", "tăng ca", "kpi",
            "burnout", "dự án", "đi làm", "văn phòng", "thất nghiệp", "chạy việc",
            "áp lực việc", "công ty", "overtime", "báo cáo",
        ),
    },
    "study": {
        "label_vi": "Học tập & Thi cử",
        "keywords": (
            "học tập", "thi cử", "kỳ thi", "bài tập", "đồ án", "luận văn",
            "điểm số", "học hành", "bài kiểm tra", "tốt nghiệp", "môn học",
            "ôn thi", "giảng viên", "học kỳ", "trường học",
        ),
    },
    "sleep": {
        "label_vi": "Giấc ngủ & Kiệt sức",
        "keywords": (
            "mất ngủ", "khó ngủ", "thức khuya", "thiếu ngủ", "giấc ngủ",
            "ngủ không sâu", "trằn trọc", "ngủ ngon", "ngủ được", "ngủ sớm",
            "mệt rã rời", "kiệt sức", "thiếu năng lượng",
        ),
    },
    "relationship": {
        "label_vi": "Mối quan hệ & Tình cảm",
        "keywords": (
            "người yêu", "chia tay", "cãi nhau", "bạn bè", "cô đơn",
            "mối quan hệ", "tình cảm", "xung đột", "hiểu lầm", "xa cách",
            "hẹn hò", "tổn thương",
        ),
    },
    "family": {
        "label_vi": "Gia đình",
        "keywords": (
            "gia đình", "bố mẹ", "ba mẹ", "cha mẹ", "con cái", "vợ chồng",
            "anh chị em", "nhà cửa", "mẹ mình", "bố mình", "người thân",
        ),
    },
    "finance": {
        "label_vi": "Tài chính & Chi tiêu",
        "keywords": (
            "tiền bạc", "tài chính", "nợ nần", "chi tiêu", "tiền lương",
            "học phí", "kinh tế", "tiền nhà", "thiếu tiền", "nợ",
        ),
    },
    "health": {
        "label_vi": "Sức khỏe thể chất",
        "keywords": (
            "đau đầu", "sức khỏe", "tim đập nhanh", "khó thở", "đau dạ dày",
            "ốm", "bệnh", "đau mỏi", "chóng mặt",
        ),
    },
    "self_pressure": {
        "label_vi": "Áp lực bản thân & Lo âu",
        "keywords": (
            "áp lực bản thân", "tự ti", "sợ thất bại", "quá tải", "hoang mang",
            "mất phương hướng", "lo âu", "lo lắng", "bất an", "so sánh bản thân",
            "tự trách", "căng thẳng", "stress", "áp lực",
        ),
    },
}

RELIEF_PATTERNS: Tuple[str, ...] = (
    "không còn căng thẳng",
    "không căng thẳng nữa",
    "không còn stress",
    "không stress nữa",
    "hết căng thẳng",
    "hết stress",
    "đỡ căng thẳng",
    "đỡ stress",
    "giảm căng thẳng",
    "không còn áp lực",
    "không áp lực nữa",
    "hết áp lực",
    "đỡ áp lực",
    "không còn lo",
    "không lo nữa",
    "hết lo",
    "đỡ lo",
    "đã ổn hơn",
    "ổn hơn nhiều",
    "ổn rồi",
    "nhẹ nhõm",
    "nhẹ lòng",
    "giải quyết xong",
    "xong hết rồi",
    "qua rồi",
    "vượt qua rồi",
    "ngủ ngon hơn",
    "ngủ được rồi",
    "hết mất ngủ",
    "đỡ mệt hơn",
    "thoải mái hơn",
    "bớt căng thẳng",
    "bớt lo",
    "bớt áp lực",
    "không còn bận tâm",
    "không sao nữa",
)

STRESS_CUE_PATTERNS: Tuple[str, ...] = (
    "căng thẳng",
    "stress",
    "áp lực",
    "mệt mỏi",
    "kiệt sức",
    "quá tải",
    "lo lắng",
    "lo âu",
    "bất an",
    "mất ngủ",
    "khó ngủ",
    "chán nản",
    "buồn",
    "bế tắc",
    "hoang mang",
    "khó chịu",
    "ngợp",
    "đau đầu",
    "cãi nhau",
    "sợ",
    "nặng nề",
    "rối bời",
    "không chịu nổi",
)

SPECIFIC_TOPICS = ("work", "study", "sleep", "relationship", "family", "finance", "health")


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _to_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return _now_utc()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _norm_vi_stress(text: str) -> str:
    s = (text or "").replace("đ", "d").replace("Đ", "d")
    decomposed = unicodedata.normalize("NFD", s)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return " ".join(stripped.lower().split())


_NORMALIZED_TOPIC_KWS: Dict[str, Tuple[str, ...]] = {
    k: tuple(_norm_vi_stress(kw) for kw in v["keywords"])
    for k, v in STRESS_TOPIC_CATALOG.items()
}
_NORMALIZED_RELIEF: Tuple[str, ...] = tuple(_norm_vi_stress(p) for p in RELIEF_PATTERNS)
_NORMALIZED_STRESS_CUES: Tuple[str, ...] = tuple(_norm_vi_stress(p) for p in STRESS_CUE_PATTERNS)
_WORK_ONLY_CUES: Tuple[str, ...] = (
    "cong viec", "sep", "dong nghiep", "tang ca", "kpi", "di lam", "van phong", "cong ty", "overtime",
)


def _split_clauses(text: str) -> List[str]:
    raw = _norm_vi_stress(text)
    if not raw:
        return []
    parts = re.split(r"[.!?;,\n]+|\b(?:nhung ma|nhung|tuy nhien)\b", raw)
    return [p.strip() for p in parts if p and p.strip()]


def _match_topics_in_clause(clause: str) -> List[str]:
    matched: List[str] = []
    for key in SPECIFIC_TOPICS:
        kws = _NORMALIZED_TOPIC_KWS[key]
        if any(kw in clause for kw in kws):
            matched.append(key)
    # Disambiguate student project deadlines ("deadline đồ án") from office work
    if "study" in matched and "work" in matched:
        if not any(w in clause for w in _WORK_ONLY_CUES):
            matched.remove("work")
    if not matched:
        if any(kw in clause for kw in _NORMALIZED_TOPIC_KWS["self_pressure"]):
            matched.append("self_pressure")
    return matched


def _clause_has_relief(clause: str) -> bool:
    return any(pat in clause for pat in _NORMALIZED_RELIEF)


def _clause_has_stress(clause: str) -> bool:
    return any(pat in clause for pat in _NORMALIZED_STRESS_CUES)


def extract_topic_signals_from_text(
    text: str,
    *,
    base_stress_1_5: Optional[int] = None,
) -> List[Tuple[str, str, float]]:
    """Return list of `(topic_key, direction, intensity_delta)` from Vietnamese user text."""
    clauses = _split_clauses(text)
    if not clauses:
        return []

    signals: Dict[str, Tuple[str, float]] = {}
    has_general_relief = False

    for clause in clauses:
        is_relief = _clause_has_relief(clause)
        is_stress = _clause_has_stress(clause)
        topics = _match_topics_in_clause(clause)

        if is_relief:
            if topics:
                for tkey in topics:
                    signals[tkey] = ("relief", -40.0)
            else:
                has_general_relief = True
            continue

        if topics and (is_stress or (base_stress_1_5 is not None and base_stress_1_5 >= 3)):
            delta = 26.0
            if base_stress_1_5 is not None:
                if base_stress_1_5 >= 5:
                    delta = 38.0
                elif base_stress_1_5 >= 4:
                    delta = 32.0
                elif base_stress_1_5 <= 2:
                    delta = 14.0
            for tkey in topics:
                # Relief in a later clause wins over earlier stress in the same message
                if tkey not in signals or signals[tkey][0] != "relief":
                    signals[tkey] = ("stress", delta)

    result: List[Tuple[str, str, float]] = [
        (tkey, direction, delta) for tkey, (direction, delta) in signals.items()
    ]
    if has_general_relief and not any(d == "relief" for _, d, _ in result):
        result.append(("_general_relief", "relief", -25.0))
    return result


class StressTopicService:
    @staticmethod
    def record_text_signals(
        db: Session,
        *,
        user_id: str,
        text: str,
        source_type: str,
        base_stress_1_5: Optional[int] = None,
        commit: bool = False,
    ) -> List[UserStressTopicEvent]:
        """Extract & persist stress/relief topic events from real user input."""
        extracted = extract_topic_signals_from_text(text, base_stress_1_5=base_stress_1_5)
        if not extracted:
            return []

        now = _now_utc()
        created: List[UserStressTopicEvent] = []

        # Resolve general relief ("mình hết căng thẳng rồi") onto currently active stressors
        resolved_signals: List[Tuple[str, str, float]] = []
        for tkey, direction, delta in extracted:
            if tkey == "_general_relief":
                since = now - timedelta(days=14)
                recent_rows = (
                    db.query(UserStressTopicEvent)
                    .filter(
                        UserStressTopicEvent.user_id == user_id,
                        UserStressTopicEvent.created_at >= since,
                    )
                    .all()
                )
                totals: Dict[str, float] = {}
                for r in recent_rows:
                    totals[r.topic_key] = totals.get(r.topic_key, 0.0) + float(r.intensity_delta or 0.0)
                active_keys = [k for k, v in sorted(totals.items(), key=lambda kv: -kv[1]) if v > 10.0][:2]
                for ak in active_keys:
                    resolved_signals.append((ak, "relief", -25.0))
            else:
                resolved_signals.append((tkey, direction, delta))

        for tkey, direction, delta in resolved_signals:
            meta = STRESS_TOPIC_CATALOG.get(tkey)
            if not meta:
                continue
            ev = UserStressTopicEvent(
                user_id=user_id,
                topic_key=tkey,
                topic_label_vi=meta["label_vi"],
                source_type=source_type,
                direction=direction,
                intensity_delta=delta,
                created_at=now,
            )
            db.add(ev)
            created.append(ev)

        if created:
            if commit:
                db.commit()
            else:
                db.flush()
        return created

    @staticmethod
    def build_dashboard_stress_summary(
        db: Session,
        user_id: str,
        *,
        days: int = 14,
    ) -> Dict[str, Any]:
        """Synthesize a real-data stress driver summary for /dashboard/overview."""
        now = _now_utc()
        since = now - timedelta(days=days)

        events = (
            db.query(UserStressTopicEvent)
            .filter(
                UserStressTopicEvent.user_id == user_id,
                UserStressTopicEvent.created_at >= since,
            )
            .order_by(UserStressTopicEvent.created_at.asc())
            .all()
        )

        # Accumulate topic states from persisted events
        topic_buckets: Dict[str, Dict[str, Any]] = {}
        sources_seen: set[str] = set()

        def _ensure_bucket(tkey: str) -> Dict[str, Any]:
            if tkey not in topic_buckets:
                label = STRESS_TOPIC_CATALOG.get(tkey, {}).get("label_vi", tkey)
                topic_buckets[tkey] = {
                    "topic_key": tkey,
                    "label_vi": label,
                    "score": 0.0,
                    "peak_score": 0.0,
                    "mentions_count": 0,
                    "relief_count": 0,
                    "last_direction": "stress",
                    "last_updated_at": None,
                }
            return topic_buckets[tkey]

        for ev in events:
            b = _ensure_bucket(ev.topic_key)
            ev_dt = _to_utc(ev.created_at)
            age_days = max(0.0, (now - ev_dt).total_seconds() / 86400.0)
            decay = max(0.35, 1.0 - (age_days / float(days + 4)))

            if ev.direction == "relief":
                # Relief meaningfully lowers intensity immediately (user explicitly said they're less stressed)
                reduction = abs(float(ev.intensity_delta or 35.0))
                b["score"] = max(0.0, b["score"] * 0.55 - reduction * 0.5)
                b["relief_count"] += 1
                b["last_direction"] = "relief"
            else:
                add = abs(float(ev.intensity_delta or 25.0)) * decay
                b["score"] = min(100.0, b["score"] + add)
                b["peak_score"] = max(b["peak_score"], b["score"])
                b["mentions_count"] += 1
                b["last_direction"] = "stress"

            b["last_updated_at"] = ev_dt
            sources_seen.add(f"{ev.source_type}:{ev.id}")

        # Fallback enrichment from historical check-ins, journals, AI analyses & screenings when no events exist yet
        if not events:
            import json as _json
            from app.models.clinical import ScreeningResult

            checkins = (
                db.query(EmotionCheckin)
                .filter(EmotionCheckin.user_id == user_id, EmotionCheckin.created_at >= since)
                .order_by(EmotionCheckin.created_at.asc())
                .limit(20)
                .all()
            )
            for ck in checkins:
                note_txt = ""
                if ck.note:
                    try:
                        note_txt = decrypt_field(ck.note) or ck.note
                    except Exception:
                        note_txt = ck.note
                combined_ck = f"{ck.mood_label or ''} {note_txt}".strip()
                extracted_ck = extract_topic_signals_from_text(
                    combined_ck, base_stress_1_5=ck.stress_level
                )
                # Even if user checked in with high stress (>=4) or low mood (<=2) without typing a note
                if not extracted_ck and (
                    (ck.stress_level is not None and int(ck.stress_level) >= 4)
                    or (ck.mood_score is not None and int(ck.mood_score) <= 2)
                ):
                    extracted_ck = [
                        (
                            "self_pressure",
                            "stress",
                            34.0 if (ck.stress_level or 0) >= 5 else 24.0,
                        )
                    ]
                for tkey, direction, delta in extracted_ck:
                    if tkey == "_general_relief":
                        continue
                    b = _ensure_bucket(tkey)
                    if direction == "relief":
                        b["score"] = max(0.0, b["score"] * 0.5 - 20.0)
                        b["relief_count"] += 1
                        b["last_direction"] = "relief"
                    else:
                        b["score"] = min(100.0, b["score"] + abs(delta))
                        b["peak_score"] = max(b["peak_score"], b["score"])
                        b["mentions_count"] += 1
                        b["last_direction"] = "stress"
                    b["last_updated_at"] = _to_utc(ck.created_at)
                    sources_seen.add(f"checkin:{ck.id}")

            analyses = (
                db.query(AIAnalysis)
                .filter(AIAnalysis.user_id == user_id, AIAnalysis.created_at >= since)
                .order_by(AIAnalysis.created_at.asc())
                .limit(10)
                .all()
            )
            for an in analyses:
                parts: List[str] = []
                if getattr(an, "input_text", None):
                    try:
                        parts.append(decrypt_field(an.input_text) or an.input_text)
                    except Exception:
                        parts.append(an.input_text)
                if getattr(an, "summary", None):
                    parts.append(str(an.summary))
                for jfield in ("topics_json", "stress_signals_json"):
                    raw_j = getattr(an, jfield, None)
                    if raw_j:
                        try:
                            arr = _json.loads(raw_j)
                            if isinstance(arr, list):
                                parts.extend(str(x) for x in arr if x)
                        except Exception:
                            pass
                raw_txt = " ".join(parts).strip()
                for tkey, direction, delta in extract_topic_signals_from_text(raw_txt, base_stress_1_5=4):
                    if tkey == "_general_relief":
                        continue
                    b = _ensure_bucket(tkey)
                    if direction == "relief":
                        b["score"] = max(0.0, b["score"] * 0.5 - 20.0)
                        b["relief_count"] += 1
                        b["last_direction"] = "relief"
                    else:
                        b["score"] = min(100.0, b["score"] + abs(delta))
                        b["peak_score"] = max(b["peak_score"], b["score"])
                        b["mentions_count"] += 1
                        b["last_direction"] = "stress"
                    b["last_updated_at"] = _to_utc(an.created_at)
                    sources_seen.add(f"ai_analysis:{an.id}")

            # Also incorporate elevated DASS-21 / PHQ-4 screenings when user hasn't chatted yet
            screenings = (
                db.query(ScreeningResult)
                .filter(ScreeningResult.user_id == user_id, ScreeningResult.created_at >= since)
                .order_by(ScreeningResult.created_at.desc())
                .limit(3)
                .all()
            )
            for sc in screenings:
                sev = (sc.severity_level or "").lower()
                if sev in ("moderate", "severe", "extremely_severe"):
                    delta = 42.0 if sev in ("severe", "extremely_severe") else 28.0
                    b = _ensure_bucket("self_pressure")
                    b["score"] = min(100.0, max(b["score"], delta))
                    b["peak_score"] = max(b["peak_score"], b["score"])
                    b["mentions_count"] += 1
                    b["last_direction"] = "stress"
                    b["last_updated_at"] = _to_utc(sc.created_at)
                    sources_seen.add(f"screening:{sc.id}")

            journals = (
                db.query(JournalEntry)
                .filter(JournalEntry.user_id == user_id, JournalEntry.created_at >= since)
                .order_by(JournalEntry.created_at.asc())
                .limit(10)
                .all()
            )
            for j in journals:
                txt = ""
                if j.content:
                    try:
                        txt = decrypt_field(j.content) or j.content
                    except Exception:
                        txt = j.content
                combined = f"{j.title or ''} {txt}"
                for tkey, direction, delta in extract_topic_signals_from_text(combined, base_stress_1_5=3):
                    if tkey == "_general_relief":
                        continue
                    b = _ensure_bucket(tkey)
                    if direction == "relief":
                        b["score"] = max(0.0, b["score"] * 0.5 - 20.0)
                        b["relief_count"] += 1
                        b["last_direction"] = "relief"
                    else:
                        b["score"] = min(100.0, b["score"] + abs(delta) * 0.85)
                        b["peak_score"] = max(b["peak_score"], b["score"])
                        b["mentions_count"] += 1
                        b["last_direction"] = "stress"
                    b["last_updated_at"] = _to_utc(j.created_at)
                    sources_seen.add(f"journal:{j.id}")

        active_stressors: List[Dict[str, Any]] = []
        relieved_stressors: List[Dict[str, Any]] = []

        for b in topic_buckets.values():
            score_int = int(round(b["score"]))
            if score_int >= 65:
                level = "high"
            elif score_int >= 35:
                level = "moderate"
            elif score_int >= 15:
                level = "low"
            else:
                level = "relieved"

            if b["last_direction"] == "relief":
                trend = "decreasing"
            elif b["mentions_count"] >= 2 and score_int >= 55:
                trend = "increasing"
            else:
                trend = "stable"

            item = {
                "topic_key": b["topic_key"],
                "label_vi": b["label_vi"],
                "score": score_int,
                "level": level,
                "trend": trend,
                "mentions_count": b["mentions_count"],
                "relief_count": b["relief_count"],
                "last_updated_at": b["last_updated_at"].isoformat() if b["last_updated_at"] else None,
            }
            if score_int >= 15:
                active_stressors.append(item)
            elif b["relief_count"] > 0:
                relieved_stressors.append(item)

        active_stressors.sort(key=lambda x: (-x["score"], -x["mentions_count"], x["topic_key"]))
        relieved_stressors.sort(key=lambda x: (-x["relief_count"], x["topic_key"]))

        if active_stressors:
            overall_score = active_stressors[0]["score"]
            overall_level = active_stressors[0]["level"]
            top_names = ", ".join(s["label_vi"] for s in active_stressors[:2])
            level_vi = (
                "mức cao"
                if overall_level == "high"
                else "mức trung bình"
                if overall_level == "moderate"
                else "mức nhẹ"
            )
            summary_parts = [
                f"Dựa trên {max(1, len(sources_seen))} ghi nhận gần đây của bạn, nguồn căng thẳng nổi bật hiện tại tập trung vào {top_names} ({level_vi})."
            ]
            if relieved_stressors:
                relieved_names = ", ".join(r["label_vi"] for r in relieved_stressors[:2])
                summary_parts.append(
                    f"Tin vui: áp lực về {relieved_names} đã giảm rõ rệt sau các cuộc tâm sự gần đây."
                )
            elif any(s["trend"] == "decreasing" for s in active_stressors):
                decreasing_names = ", ".join(
                    s["label_vi"] for s in active_stressors if s["trend"] == "decreasing"
                )
                summary_parts.append(
                    f"Mức độ căng thẳng về {decreasing_names} đang có xu hướng hạ dần."
                )
            summary_text_vi = " ".join(summary_parts)
        elif relieved_stressors:
            overall_score = 0
            overall_level = "relieved"
            relieved_names = ", ".join(r["label_vi"] for r in relieved_stressors[:2])
            summary_text_vi = (
                f"Các nguồn căng thẳng trước đây ({relieved_names}) đều đã lắng dịu rõ rệt theo những chia sẻ gần nhất của bạn. Hãy tiếp tục giữ nhịp chăm sóc nhẹ nhàng nhé!"
            )
        else:
            overall_score = 0
            overall_level = "none"
            summary_text_vi = (
                "Chưa ghi nhận nguồn căng thẳng nổi bật nào trong 14 ngày qua. Khi bạn check-in, viết nhật ký hoặc tâm sự cùng Trợ lý AI, hệ thống sẽ tự động tổng hợp các chủ đề áp lực và cập nhật mức giảm khi bạn chia sẻ đã đỡ căng thẳng."
            )

        return {
            "overall_level": overall_level,
            "overall_score": overall_score,
            "summary_text_vi": summary_text_vi,
            "summary_vi": summary_text_vi,
            "data_sources_count": len(sources_seen),
            "active_stressors": active_stressors[:5],
            "relieved_stressors": relieved_stressors[:4],
        }
