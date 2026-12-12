"""Curated, vetted & Admin-extensible non-clinical Activity Library for Adaptive Wellness Plan.

All daily activity recommendations (rule-based, deep-analysis scheduled, or AI-shared) are
selected from the vetted catalog (seeded into `wellness_exercises` and editable by Admin,
including embedded YouTube instructional video links).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
import re
from typing import Any, Dict, List, Optional, Sequence
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.base import utc_now
from app.models.wellness import WellnessExercise

try:
    _VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
except Exception:
    _VN_TZ = timezone(timedelta(hours=7))


TIME_PERIOD_CONFIG: Dict[str, Dict[str, Any]] = {
    "morning": {
        "label_vi": "Buổi sáng",
        "window_vi": "05:00 – 11:59",
        "headline_vi": "Khởi động tâm trí & năng lượng buổi sáng",
        "rationale_vi": "Buổi sáng phù hợp nhất với ánh sáng tự nhiên, hít thở tỉnh táo, giãn cơ nhẹ và chọn 1 mục tiêu tập trung rõ ràng.",
        "preferred_categories": ["gentle_movement", "focus_study", "breathing", "grounding"],
        "preferred_ids": [
            "sunlight_morning_reset",
            "warm_water_pause",
            "gentle_yoga_desk_8",
            "mindful_walk_10",
            "box_breathing_4444",
            "pomodoro_calm_15",
            "exam_nerve_reset",
        ],
        "avoid_ids": ["screen_off_winddown", "pmr_sleep_release", "breath_478_sleep"],
    },
    "midday": {
        "label_vi": "Buổi trưa",
        "window_vi": "12:00 – 14:59",
        "headline_vi": "Tái nạp nhanh & xả áp lực giữa ngày",
        "rationale_vi": "Giữa ngày cơ thể dễ mỏi mắt, căng cổ vai và hụt tập trung — các bài tập ngắn 2–5 phút giúp phục hồi nhanh mà không gây buồn ngủ.",
        "preferred_categories": ["gentle_movement", "breathing", "grounding", "rest_social"],
        "preferred_ids": [
            "desk_eye_neck_release",
            "neck_shoulder_stretch",
            "physiological_sigh_2m",
            "breath_446",
            "warm_water_pause",
            "grounding_54321",
        ],
        "avoid_ids": ["screen_off_winddown", "pmr_sleep_release", "sunlight_morning_reset"],
    },
    "afternoon": {
        "label_vi": "Buổi chiều",
        "window_vi": "15:00 – 17:59",
        "headline_vi": "Giữ nhịp tập trung & giải toả mệt mỏi cuối giờ",
        "rationale_vi": "Buổi chiều thường tích tụ áp lực công việc/học tập — ưu tiên bài tập giữ tĩnh tâm, chống quá tải và khép lại ngày làm việc gọn gàng.",
        "preferred_categories": ["focus_study", "breathing", "gentle_movement", "grounding"],
        "preferred_ids": [
            "work_shutdown_ritual",
            "pomodoro_calm_15",
            "box_breathing_4444",
            "neck_shoulder_stretch",
            "desk_eye_neck_release",
            "exam_nerve_reset",
            "grounding_54321",
        ],
        "avoid_ids": ["sunlight_morning_reset", "screen_off_winddown"],
    },
    "evening": {
        "label_vi": "Buổi tối",
        "window_vi": "18:00 – 21:59",
        "headline_vi": "Khép lại ngày nhẹ nhàng & lắng nghe cảm xúc",
        "rationale_vi": "Buổi tối là lúc hạ nhịp hệ thần kinh, viết vài dòng giải toả suy nghĩ, tự trắc ẩn và kết nối êm dịu cùng người thân.",
        "preferred_categories": ["reflection", "rest_social", "sleep_hygiene", "gentle_movement", "breathing"],
        "preferred_ids": [
            "work_shutdown_ritual",
            "brain_dump_paper",
            "one_line_checkin",
            "self_compassion_break",
            "kind_message_friend",
            "body_scan_micro",
            "gentle_yoga_desk_8",
        ],
        "avoid_ids": ["sunlight_morning_reset", "pomodoro_calm_15", "exam_nerve_reset"],
    },
    "night": {
        "label_vi": "Đêm muộn",
        "window_vi": "22:00 – 04:59",
        "headline_vi": "Thư giãn sâu & chuẩn bị giấc ngủ êm",
        "rationale_vi": "Đêm muộn nên tránh hoàn toàn bài tập kích thích; ưu tiên hít thở 4-7-8, thả lỏng cơ và ngắt màn hình để dễ vào giấc ngủ sâu.",
        "preferred_categories": ["sleep_hygiene", "breathing", "rest_social"],
        "preferred_ids": [
            "breath_478_sleep",
            "pmr_sleep_release",
            "screen_off_winddown",
            "body_scan_micro",
            "self_compassion_break",
            "breath_446",
        ],
        "avoid_ids": ["sunlight_morning_reset", "pomodoro_calm_15", "exam_nerve_reset", "mindful_walk_10"],
    },
}


def get_time_of_day_context(local_hour: Optional[int] = None) -> Dict[str, Any]:
    """Return adaptive wellness time-of-day context (Asia/Ho_Chi_Minh by default)."""
    if local_hour is None:
        hour = datetime.now(timezone.utc).astimezone(_VN_TZ).hour
    else:
        hour = max(0, min(23, int(local_hour)))

    if 5 <= hour < 12:
        period = "morning"
    elif 12 <= hour < 15:
        period = "midday"
    elif 15 <= hour < 18:
        period = "afternoon"
    elif 18 <= hour < 22:
        period = "evening"
    else:
        period = "night"

    cfg = TIME_PERIOD_CONFIG[period]
    return {
        "period": period,
        "local_hour": hour,
        "label_vi": cfg["label_vi"],
        "window_vi": cfg["window_vi"],
        "headline_vi": cfg["headline_vi"],
        "rationale_vi": cfg["rationale_vi"],
        "preferred_categories": list(cfg["preferred_categories"]),
        "preferred_ids": list(cfg["preferred_ids"]),
        "avoid_ids": list(cfg["avoid_ids"]),
    }


def annotate_library_with_time_of_day(
    items: List[Dict[str, Any]],
    local_hour: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Tag each activity with matching `time_slots` and `recommended_for_now` for UI sorting/badges."""
    ctx = get_time_of_day_context(local_hour)
    current_period = ctx["period"]
    current_pref_ids = set(ctx["preferred_ids"])
    current_pref_cats = set(ctx["preferred_categories"])
    current_avoid_ids = set(ctx["avoid_ids"])

    annotated: List[Dict[str, Any]] = []
    for item in items:
        copy_item = dict(item)
        act_id = copy_item.get("id", "")
        cat = copy_item.get("category", "")
        slots: List[str] = []
        for p_key, p_cfg in TIME_PERIOD_CONFIG.items():
            if act_id in p_cfg["avoid_ids"]:
                continue
            if act_id in p_cfg["preferred_ids"] or cat in p_cfg["preferred_categories"]:
                slots.append(p_key)
        copy_item["time_slots"] = slots or [current_period]
        copy_item["recommended_for_now"] = (
            act_id not in current_avoid_ids
            and (act_id in current_pref_ids or cat in current_pref_cats)
        )
        copy_item["time_match_priority"] = (
            2 if act_id in current_pref_ids else (1 if copy_item["recommended_for_now"] else 0)
        )
        annotated.append(copy_item)
    return annotated


def recommend_for_time_of_day(
    db: Optional[Session],
    *,
    local_hour: Optional[int] = None,
    exclude_ids: Sequence[str] = (),
    limit: int = 4,
) -> List[Dict[str, Any]]:
    """Return top vetted activities specifically matched to the current time of day."""
    ctx = get_time_of_day_context(local_hour)
    pool = annotate_library_with_time_of_day(list_library_dicts(db, include_inactive=False), local_hour=ctx["local_hour"])
    excluded = set(exclude_ids)
    avoid = set(ctx["avoid_ids"])
    by_id = {a["id"]: a for a in pool}

    out: List[Dict[str, Any]] = []
    seen: set[str] = set(excluded)
    for pid in ctx["preferred_ids"]:
        if pid in by_id and pid not in seen:
            out.append(dict(by_id[pid]))
            seen.add(pid)
            if len(out) >= limit:
                return out

    for act in pool:
        if act["id"] in seen or act["id"] in avoid:
            continue
        if act.get("category") in ctx["preferred_categories"]:
            out.append(dict(act))
            seen.add(act["id"])
            if len(out) >= limit:
                return out

    for act in pool:
        if act["id"] not in seen:
            out.append(dict(act))
            seen.add(act["id"])
            if len(out) >= limit:
                break
    return out

VALID_CATEGORIES = frozenset(
    {
        "breathing",
        "grounding",
        "gentle_movement",
        "reflection",
        "rest_social",
        "sleep_hygiene",
        "focus_study",
    }
)
VALID_ENERGIES = frozenset({"low", "medium", "high"})
VALID_INTENSITIES = frozenset({"ultra_gentle", "gentle", "moderate"})

_YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


def extract_youtube_video_id(raw_url: Optional[str]) -> Optional[str]:
    """Trích mã video 11 ký tự từ URL YouTube (watch, youtu.be, shorts, embed)."""
    if not raw_url or not isinstance(raw_url, str):
        return None
    url = raw_url.strip()
    if not url:
        return None
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if host == "youtu.be":
        vid = parsed.path.lstrip("/").split("/")[0]
        return vid if _YOUTUBE_ID_RE.match(vid) else None
    if host in ("youtube.com", "m.youtube.com", "youtube-nocookie.com"):
        if parsed.path == "/watch":
            vid = (parse_qs(parsed.query).get("v") or [""])[0]
            return vid if _YOUTUBE_ID_RE.match(vid) else None
        for prefix in ("/embed/", "/shorts/", "/live/"):
            if parsed.path.startswith(prefix):
                vid = parsed.path[len(prefix) :].split("/")[0]
                return vid if _YOUTUBE_ID_RE.match(vid) else None
    return None


def validate_youtube_url(raw_url: Optional[str]) -> Optional[str]:
    """Chuẩn hóa URL YouTube hợp lệ (trả None nếu rỗng, raise ValueError nếu URL không phải YouTube)."""
    if raw_url is None:
        return None
    cleaned = raw_url.strip()
    if not cleaned:
        return None
    vid = extract_youtube_video_id(cleaned)
    if not vid:
        raise ValueError("Liên kết video phải là URL YouTube hợp lệ (youtube.com/watch?v=... hoặc youtu.be/...).")
    return f"https://www.youtube.com/watch?v={vid}"


@dataclass(frozen=True)
class WellnessActivity:
    id: str
    title: str
    category: str
    duration_minutes: int
    energy_required: str  # low | medium | high
    intensity: str  # ultra_gentle | gentle | moderate
    needs_tags: tuple[str, ...]
    short_description: str
    guide_steps: tuple[str, ...]
    target_audiences: tuple[str, ...] = ("Mọi đối tượng",)
    video_url: Optional[str] = None
    sort_order: int = 100

    def to_dict(self, *, duration_override: Optional[int] = None) -> Dict[str, Any]:
        data = asdict(self)
        data["needs_tags"] = list(self.needs_tags)
        data["guide_steps"] = list(self.guide_steps)
        data["target_audiences"] = list(self.target_audiences)
        if duration_override is not None:
            data["duration_minutes"] = max(2, min(45, int(duration_override)))
        # Giữ tương thích cả key mới và key cũ của Frontend
        data["description_vi"] = self.short_description
        data["effort_level"] = self.energy_required
        data["is_active"] = True
        data["status"] = "pending"
        return data


# 24 bài tập chăm sóc tinh thần chi tiết, bám sát nhiều đối tượng kèm video YouTube hướng dẫn
ACTIVITY_LIBRARY: tuple[WellnessActivity, ...] = (
    # --- 1. HÔ HẤP & HẠ NHỊP CĂNG THẲNG CẤP ---
    WellnessActivity(
        id="breath_446",
        title="Thở chậm 4-4-6 để dịu nhịp tim",
        category="breathing",
        duration_minutes=3,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("calm_mind", "sleep_rest", "emotional_clarity"),
        target_audiences=("Mọi đối tượng", "Người lo âu", "Người mới bắt đầu"),
        short_description="Hít vào 4 giây, giữ nhẹ 4 giây, thở ra chậm 6 giây giúp kích hoạt hệ thần kinh phó giao cảm.",
        guide_steps=(
            "Ngồi tựa lưng thoải mái hoặc nằm ngửa, đặt một tay lên ngực và một tay lên bụng.",
            "Hít vào chậm rãi bằng mũi trong 4 giây, cảm nhận bụng phồng nhẹ.",
            "Giữ hơi tự nhiên trong 4 giây mà không gồng cổ hay vai.",
            "Thở ra thật êm qua miệng trong 6 giây như đang thổi nhẹ qua ống hút.",
            "Lặp lại 6 vòng và quan sát nhịp tim dịu dần xuống.",
        ),
        video_url="https://www.youtube.com/watch?v=aNXKjGFUlMs",
        sort_order=10,
    ),
    WellnessActivity(
        id="box_breathing_4444",
        title="Thở hộp 4-4-4-4 ổn định tâm trí trước áp lực",
        category="breathing",
        duration_minutes=4,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("calm_mind", "daily_rhythm"),
        target_audiences=("Nhân viên văn phòng", "Sinh viên", "Người lo âu"),
        short_description="Kỹ thuật thở 4 nhịp đều nhau giúp lấy lại sự điềm tĩnh nhanh trước cuộc họp hoặc giờ thi.",
        guide_steps=(
            "Ngồi thẳng lưng trên ghế, thả lỏng hai vai và hai bàn tay đặt lên đùi.",
            "Hít vào đều qua mũi trong 4 giây.",
            "Giữ hơi trong 4 giây, giữ cơ mặt hoàn toàn thư giãn.",
            "Thở ra chậm qua mũi hoặc miệng trong 4 giây, rồi nghỉ 4 giây trước khi bắt đầu vòng mới.",
            "Thực hiện 5–6 chu kỳ liên tiếp.",
        ),
        video_url="https://www.youtube.com/watch?v=tEmt1Znux58",
        sort_order=12,
    ),
    WellnessActivity(
        id="physiological_sigh_2m",
        title="Thở dài sinh lý 2 nhịp xả căng tức thì",
        category="breathing",
        duration_minutes=2,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("calm_mind", "emotional_clarity"),
        target_audiences=("Nhân viên văn phòng", "Sinh viên", "Phụ huynh"),
        short_description="Hít 2 nhịp ngắn bằng mũi nối tiếp nhau rồi thở ra thật dài để hạ stress trong dưới 2 phút.",
        guide_steps=(
            "Hít sâu một hơi qua mũi đến khoảng 80% dung tích phổi.",
            "Ngay lập tức hít thêm một hơi ngắn thứ hai qua mũi để phổi mở trọn vẹn.",
            "Thở ra thật chậm và dài qua miệng đến khi hết hơi.",
            "Lặp lại 4–5 lần bất cứ khi nào thấy ngực nặng hoặc đầu óc quá tải.",
        ),
        video_url="https://www.youtube.com/watch?v=rBdhnQo21Co",
        sort_order=14,
    ),
    # --- 2. NEO CẢM GIÁC & CHÁNH NIỆM ---
    WellnessActivity(
        id="grounding_54321",
        title="Neo cảm giác 5-4-3-2-1 đưa tâm trí về hiện tại",
        category="grounding",
        duration_minutes=4,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("calm_mind", "emotional_clarity"),
        target_audiences=("Người lo âu", "Sinh viên", "Mọi đối tượng"),
        short_description="Ngắt vòng suy nghĩ lo âu bằng cách gọi tên các giác quan thực tế xung quanh bạn.",
        guide_steps=(
            "Nhìn quanh phòng và gọi thầm 5 vật bạn thấy rõ nhất (màu sắc, hình dáng).",
            "Chạm tay và cảm nhận 4 bề mặt tiếp xúc (mặt bàn, quần áo, bàn chân chạm sàn...).",
            "Lắng nghe 3 âm thanh khác nhau ở gần và ở xa.",
            "Nhận biết 2 mùi hương thoang thoảng quanh bạn.",
            "Gọi tên 1 cảm giác dễ chịu hoặc 1 điều bạn đang an toàn lúc này.",
        ),
        video_url="https://www.youtube.com/watch?v=30VMIEmA114",
        sort_order=20,
    ),
    WellnessActivity(
        id="body_scan_micro",
        title="Quét cơ thể (Body Scan) thả lỏng từ trán xuống chân",
        category="grounding",
        duration_minutes=5,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("sleep_rest", "calm_mind"),
        target_audiences=("Người mất ngủ", "Nhân viên văn phòng", "Mọi đối tượng"),
        short_description="Nhận biết từng vùng cơ đang gồng cứng và chủ động thả lỏng nhẹ nhàng trong 5 phút.",
        guide_steps=(
            "Ngồi tựa lưng hoặc nằm thoải mái, khép nhẹ mắt.",
            "Đưa sự chú ý tới trán, vùng quanh mắt và hàm — thả lỏng hoàn toàn cơ mặt.",
            "Hạ hai vai xuống xa tai, mở nhẹ lòng bàn tay.",
            "Thả lỏng vùng bụng, lưng dưới, hai đùi và bàn chân đang chạm sàn/giường.",
            "Hít một hơi sâu rồi nhẹ nhàng mở mắt trở lại.",
        ),
        video_url="https://www.youtube.com/watch?v=ihwcw_ofuME",
        sort_order=22,
    ),
    WellnessActivity(
        id="cold_water_dive_reflex",
        title="Làm dịu thần kinh bằng nước mát & thả lỏng hàm",
        category="grounding",
        duration_minutes=3,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("calm_mind", "emotional_clarity"),
        target_audiences=("Người lo âu", "Người căng thẳng cao"),
        short_description="Dùng cảm giác mát lạnh nhẹ lên cổ tay và gò má để nhanh chóng giảm nhịp hồi hộp.",
        guide_steps=(
            "Rửa hai cổ tay dưới vòi nước mát hoặc áp khăn mát lên gò má 20–30 giây.",
            "Hạ lưỡi rời khỏi vòm miệng và tách nhẹ hai hàm răng để giải tỏa căng cơ hàm.",
            "Thở ra chậm hơn nhịp hít vào trong 4 nhịp tiếp theo.",
            "Lau khô tay và ngồi nghỉ yên 1 phút.",
        ),
        video_url="https://www.youtube.com/watch?v=odADwWzHR24",
        sort_order=24,
    ),
    WellnessActivity(
        id="nature_sound_rest",
        title="Nghỉ mắt 10 phút cùng âm thanh thiên nhiên",
        category="grounding",
        duration_minutes=10,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("sleep_rest", "calm_mind"),
        target_audiences=("Nhân viên văn phòng", "Sinh viên", "Người mất ngủ"),
        short_description="Cho mắt và hệ thần kinh nghỉ hoàn toàn khỏi màn hình cùng tiếng mưa hoặc rừng nhẹ.",
        guide_steps=(
            "Tạm đặt điện thoại úp xuống và bật âm thanh thiên nhiên ở âm lượng vừa đủ nghe.",
            "Tựa lưng thoải mái, khép mắt để cơ mắt được thư giãn sau nhiều giờ nhìn màn hình.",
            "Không cần cố ngủ, chỉ để ý âm thanh trôi qua nhẹ nhàng.",
            "Khi kết thúc, chớp mắt chậm vài lần rồi vươn vai nhẹ.",
        ),
        video_url="https://www.youtube.com/watch?v=eKFTSSKCzWA",
        sort_order=26,
    ),
    # --- 3. GIẤC NGỦ & NHỊP SINH HỌC ---
    WellnessActivity(
        id="breath_478_sleep",
        title="Thở 4-7-8 chuẩn bị vào giấc ngủ sâu",
        category="sleep_hygiene",
        duration_minutes=5,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("sleep_rest", "calm_mind"),
        target_audiences=("Người mất ngủ", "Sinh viên", "Nhân viên văn phòng"),
        short_description="Kỹ thuật thở thư giãn buổi tối giúp hạ tần số suy nghĩ quay vòng trước giờ đi ngủ.",
        guide_steps=(
            "Nằm thoải mái trên giường, tắt đèn chính và để ánh sáng thật dịu.",
            "Hít nhẹ qua mũi trong 4 giây.",
            "Giữ hơi nhẹ nhàng trong 7 giây (nếu thấy hơi dài có thể rút còn 5 giây).",
            "Thở ra êm ái qua miệng trong 8 giây, thả chìm toàn bộ cơ thể xuống nệm.",
            "Lặp lại 4 chu kỳ rồi để hơi thở quay về tự nhiên.",
        ),
        video_url="https://www.youtube.com/watch?v=YRPh_GaiL8s",
        sort_order=30,
    ),
    WellnessActivity(
        id="pmr_sleep_release",
        title="Thư giãn cơ tuần tiến (PMR) xả căng thẳng trước khi ngủ",
        category="sleep_hygiene",
        duration_minutes=8,
        energy_required="low",
        intensity="gentle",
        needs_tags=("sleep_rest", "calm_mind"),
        target_audiences=("Người mất ngủ", "Người căng cơ", "Mọi đối tượng"),
        short_description="Siết nhẹ rồi thả lỏng hoàn toàn từng nhóm cơ giúp cơ thể nhận tín hiệu sẵn sàng nghỉ ngơi.",
        guide_steps=(
            "Nằm ngửa trên giường, hai tay đặt xuôi theo thân.",
            "Nắm nhẹ hai bàn tay trong 5 giây rồi buông hoàn toàn 10 giây, cảm nhận sự ấm và nặng.",
            "Nhún nhẹ hai vai lên 5 giây rồi thả rơi xuống nệm 10 giây.",
            "Duỗi căng bàn chân 5 giây rồi thả lỏng hoàn toàn.",
            "Giữ yên tư thế thư giãn và thở chậm trong 1 phút cuối.",
        ),
        video_url="https://www.youtube.com/watch?v=86HUcX8ZtAk",
        sort_order=32,
    ),
    WellnessActivity(
        id="screen_off_winddown",
        title="Tắt thông báo & tạo vùng đệm 15 phút trước khi ngủ",
        category="sleep_hygiene",
        duration_minutes=15,
        energy_required="low",
        intensity="gentle",
        needs_tags=("sleep_rest", "daily_rhythm"),
        target_audiences=("Người mất ngủ", "Sinh viên", "Nhân viên văn phòng"),
        short_description="Ngắt ánh sáng xanh và tin tức dồn dập để não bộ chuyển êm sang chế độ nghỉ.",
        guide_steps=(
            "Bật chế độ Không làm phiền (Do Not Disturb) và đặt điện thoại xa tầm tay giường.",
            "Giảm độ sáng đèn phòng sang ánh vàng dịu.",
            "Chọn 1 hoạt động tĩnh: đọc 5 trang sách giấy, uống nước ấm hoặc nghe nhạc không lời.",
            "Ghi nhanh 1 dòng cho việc cần làm ngày mai ra giấy để không phải giữ trong đầu.",
        ),
        video_url="https://www.youtube.com/watch?v=1vx8iUvfyCY",
        sort_order=34,
    ),
    WellnessActivity(
        id="sunlight_morning_reset",
        title="Đón ánh sáng tự nhiên 10 phút ổn định đồng hồ sinh học",
        category="sleep_hygiene",
        duration_minutes=10,
        energy_required="medium",
        intensity="gentle",
        needs_tags=("sleep_rest", "daily_rhythm"),
        target_audiences=("Người mất ngủ", "Người làm việc tại nhà", "Sinh viên"),
        short_description="Tiếp xúc ánh nắng nhẹ buổi sáng giúp điều hòa melatonin cho giấc ngủ đêm hôm đó sâu hơn.",
        guide_steps=(
            "Mở rèm cửa hoặc bước ra ban công/sân trong vòng 60 phút sau khi thức dậy.",
            "Hướng mắt nhìn ra không gian mở tự nhiên (không nhìn thẳng mặt trời) khoảng 8–10 phút.",
            "Kết hợp uống một ly nước lọc ấm và hít thở không khí trong lành.",
            "Đặt ý định nhẹ nhàng cho 1 việc quan trọng nhất hôm nay.",
        ),
        video_url="https://www.youtube.com/watch?v=inpok4MKVLM",
        sort_order=36,
    ),
    # --- 4. VẬN ĐỘNG NHẸ PHỤC HỒI THỂ CHẤT ---
    WellnessActivity(
        id="neck_shoulder_stretch",
        title="Giãn cổ, vai và lưng nhẹ nhàng tại chỗ",
        category="gentle_movement",
        duration_minutes=5,
        energy_required="low",
        intensity="gentle",
        needs_tags=("daily_rhythm", "calm_mind"),
        target_audiences=("Nhân viên văn phòng", "Sinh viên", "Mọi đối tượng"),
        short_description="Giải phóng căng cơ cổ vai gáy tích tụ sau nhiều giờ ngồi máy tính hoặc căng thẳng.",
        guide_steps=(
            "Ngồi thẳng lưng, xoay tròn hai vai ra sau 5 vòng chậm rồi đổi chiều 5 vòng.",
            "Nghiêng tai phải hướng về vai phải, giữ êm 15 giây (không kéo mạnh), rồi đổi bên.",
            "Đan hai tay vươn lên cao khi hít vào, thở ra hạ tay xuống thả lỏng vai.",
            "Xoay nhẹ cổ tay và mắt cá chân 10 giây để lưu thông máu.",
        ),
        video_url="https://www.youtube.com/watch?v=SedzswEwpPw",
        sort_order=40,
    ),
    WellnessActivity(
        id="desk_eye_neck_release",
        title="Quy tắc 20-20-20 & giãn mắt giảm mỏi văn phòng",
        category="gentle_movement",
        duration_minutes=4,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("daily_rhythm", "calm_mind"),
        target_audiences=("Nhân viên văn phòng", "Lập trình viên", "Sinh viên"),
        short_description="Phục hồi thị lực và giảm đau đầu căng cơ sau thời gian dài làm việc trước màn hình.",
        guide_steps=(
            "Rời mắt khỏi màn hình, nhìn vào một điểm cách xa tối thiểu 6 mét trong 20–30 giây.",
            "Xoa hai lòng bàn tay vào nhau cho ấm rồi úp nhẹ lên mắt (không ấn vào nhãn cầu) 30 giây.",
            "Chớp mắt chậm 10 lần để làm ẩm bề mặt mắt.",
            "Đứng dậy vươn người nhẹ 1 phút trước khi quay lại bàn làm việc.",
        ),
        video_url="https://www.youtube.com/watch?v=6vO1wPAmiMQ",
        sort_order=42,
    ),
    WellnessActivity(
        id="gentle_yoga_desk_8",
        title="Yoga phục hồi nhẹ 8 phút giải tỏa áp lực cột sống",
        category="gentle_movement",
        duration_minutes=8,
        energy_required="medium",
        intensity="gentle",
        needs_tags=("daily_rhythm", "calm_mind", "sleep_rest"),
        target_audiences=("Nhân viên văn phòng", "Phụ huynh", "Người mới bắt đầu"),
        short_description="Chuỗi động tác giãn lưng, mở ngực và thở đều giúp cơ thể nhẹ nhõm và tỉnh táo tự nhiên.",
        guide_steps=(
            "Đứng hoặc ngồi trên thảm, vươn hai tay cao mở rộng lồng ngực trong 3 nhịp thở.",
            "Thực hiện tư thế Mèo – Bò (Cat–Cow) chậm rãi 6 lần theo nhịp hít thở.",
            "Ngồi tư thế Em bé (Child's Pose) hoặc gập người nhẹ tựa lên ghế trong 1 phút.",
            "Kết thúc bằng 3 nhịp thở chậm và thả lỏng toàn thân.",
        ),
        video_url="https://www.youtube.com/watch?v=4pKly2JojMw",
        sort_order=44,
    ),
    WellnessActivity(
        id="mindful_walk_10",
        title="Đi bộ chánh niệm 10 phút hít thở không khí ngoài trời",
        category="gentle_movement",
        duration_minutes=10,
        energy_required="medium",
        intensity="moderate",
        needs_tags=("daily_rhythm", "calm_mind", "sleep_rest"),
        target_audiences=("Mọi đối tượng", "Nhân viên văn phòng", "Người cần đổi không khí"),
        short_description="Bước đi chậm rãi không điện thoại, cảm nhận bước chân và ánh sáng tự nhiên để làm mới tâm trí.",
        guide_steps=(
            "Đặt điện thoại ở chế độ im lặng trong túi và đi bộ quanh khu vực an toàn gần nhà/công ty.",
            "Trong 3 phút đầu, chú ý cảm giác bàn chân chạm mặt đất từng bước.",
            "Trong 5 phút tiếp theo, quan sát màu xanh cây cối, bầu trời và luồng gió nhẹ.",
            "2 phút cuối đi chậm lại, hít sâu và ghi nhận sự thay đổi nhỏ trong cơ thể.",
        ),
        video_url="https://www.youtube.com/watch?v=aEqlQvczMJQ",
        sort_order=46,
    ),
    # --- 5. HỌC TẬP, CÔNG VIỆC & CHỐNG KIỆT SỨC ---
    WellnessActivity(
        id="pomodoro_calm_15",
        title="Phiên tập trung nhẹ 15 phút + nghỉ thở 3 phút",
        category="focus_study",
        duration_minutes=18,
        energy_required="medium",
        intensity="moderate",
        needs_tags=("daily_rhythm", "emotional_clarity"),
        target_audiences=("Sinh viên", "Nhân viên văn phòng", "Người dễ trì hoãn"),
        short_description="Phá vỡ cảm giác ngợp trước deadline bằng 1 khối 15 phút duy nhất không đa nhiệm.",
        guide_steps=(
            "Chọn DUY NHẤT 1 đầu việc nhỏ nhất có thể bắt đầu ngay (ví dụ: mở tài liệu và viết 3 gạch đầu dòng).",
            "Tắt các tab không liên quan và bấm hẹn giờ 15 phút.",
            "Làm chậm rãi trong 15 phút, không đòi hỏi sự hoàn hảo ngay lượt đầu.",
            "Khi chuông reo, đứng dậy nghỉ 3 phút uống nước và thở chậm.",
        ),
        video_url="https://www.youtube.com/watch?v=mNBmG24djoY",
        sort_order=50,
    ),
    WellnessActivity(
        id="exam_nerve_reset",
        title="Ổn định hồi hộp trước giờ thi / thuyết trình",
        category="focus_study",
        duration_minutes=5,
        energy_required="low",
        intensity="gentle",
        needs_tags=("calm_mind", "emotional_clarity"),
        target_audiences=("Sinh viên", "Học sinh", "Nhân viên văn phòng"),
        short_description="Kết hợp thả lỏng vai, thở ra dài và câu tự trấn an thực tế để đầu óc sáng rõ hơn.",
        guide_steps=(
            "Đặt hai chân vững trên sàn, thả lỏng đôi tay đang nắm chặt.",
            "Hít vào 4 giây và thở ra dài 6 giây trong 5 nhịp để giảm nhịp tim hồi hộp.",
            "Nhắc mình một câu thực tế: 'Mình chỉ cần làm tốt từng câu/từng ý một theo khả năng hôm nay.'",
            "Nhẩm lại 3 ý chính bạn đã chuẩn bị thay vì cố nhồi thêm kiến thức mới phút chót.",
        ),
        video_url="https://www.youtube.com/watch?v=F28MGLlpP90",
        sort_order=52,
    ),
    WellnessActivity(
        id="work_shutdown_ritual",
        title="Nghi thức khép lại ngày làm việc tránh mang áp lực về nhà",
        category="focus_study",
        duration_minutes=6,
        energy_required="low",
        intensity="gentle",
        needs_tags=("daily_rhythm", "sleep_rest", "calm_mind"),
        target_audiences=("Nhân viên văn phòng", "Người làm việc từ xa", "Quản lý"),
        short_description="Tạo ranh giới rõ giữa giờ làm và giờ nghỉ để não bộ không tiếp tục chạy việc vào buổi tối.",
        guide_steps=(
            "Viết ra tối đa 3 đầu việc ưu tiên cho ngày mai vào sổ tay hoặc ghi chú.",
            "Đóng toàn bộ tab công việc và tắt thông báo nhóm chat ngoài giờ (nếu được phép).",
            "Nói thầm với bản thân: 'Hôm nay mình đã cố gắng đủ rồi, phần còn lại để ngày mai.'",
            "Thay trang phục thoải mái hoặc rửa mặt nước ấm để đánh dấu giờ nghỉ ngơi.",
        ),
        video_url="https://www.youtube.com/watch?v=z6X5oEIg6Ak",
        sort_order=54,
    ),
    WellnessActivity(
        id="priority_one_small_step",
        title="Chia nhỏ áp lực thành 1 bước 10 phút vừa sức",
        category="reflection",
        duration_minutes=10,
        energy_required="high",
        intensity="moderate",
        needs_tags=("daily_rhythm", "emotional_clarity"),
        target_audiences=("Nhân viên văn phòng", "Sinh viên", "Phụ huynh"),
        short_description="Biến nỗi lo mơ hồ thành một bước hành động nhỏ, rõ ràng và dễ kiểm soát.",
        guide_steps=(
            "Viết tên 1 việc đang khiến bạn thấy áp lực nhất lúc này.",
            "Tách nó thành bước đầu tiên nhỏ đến mức chỉ mất tối đa 10 phút.",
            "Thực hiện bước nhỏ đó rồi dừng lại ghi nhận sự chủ động của mình.",
            "Tạm gác các bước sau sang khung giờ khác.",
        ),
        video_url="https://www.youtube.com/watch?v=ZToicYcHIOU",
        sort_order=56,
    ),
    # --- 6. CHIÊM NGHIỆM, TỰ TRẮC ẨN & KẾT NỐI ---
    WellnessActivity(
        id="one_line_checkin",
        title="Ghi 1 câu đặt tên cảm xúc hôm nay",
        category="reflection",
        duration_minutes=3,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("emotional_clarity", "daily_rhythm"),
        target_audiences=("Mọi đối tượng", "Người mới bắt đầu"),
        short_description="Chỉ cần 1 câu ngắn mô tả cảm giác thật của bạn lúc này mà không tự phán xét.",
        guide_steps=(
            "Dừng lại 1 phút và hỏi bản thân: 'Lúc này cảm xúc nào đang hiện diện rõ nhất?'",
            "Viết hoàn chỉnh câu: 'Hiện tại mình đang thấy... và điều mình cần lúc này là...'",
            "Đọc lại câu vừa viết với thái độ tôn trọng như đang nghe một người bạn thân.",
        ),
        video_url="https://www.youtube.com/watch?v=O-6f5wQXSu8",
        sort_order=60,
    ),
    WellnessActivity(
        id="brain_dump_paper",
        title="Viết xả suy nghĩ ra giấy trong 7 phút (Brain Dump)",
        category="reflection",
        duration_minutes=7,
        energy_required="medium",
        intensity="gentle",
        needs_tags=("emotional_clarity", "calm_mind", "sleep_rest"),
        target_audiences=("Người hay suy nghĩ nhiều", "Sinh viên", "Nhân viên văn phòng"),
        short_description="Đưa toàn bộ những lo toan đang xoay vòng trong đầu ra trang giấy để đầu óc nhẹ hẳn.",
        guide_steps=(
            "Lấy giấy bút hoặc mở mục Nhật ký cảm xúc, đặt đồng hồ 7 phút.",
            "Viết liên tục mọi điều đang làm bạn bận lòng mà không cần chỉnh câu chữ.",
            "Đánh dấu ngôi sao cạnh 1 điều nằm trong tầm kiểm soát của bạn.",
            "Gấp sổ lại và thở ra nhẹ nhõm.",
        ),
        video_url="https://www.youtube.com/watch?v=dArgX6S2k9k",
        sort_order=62,
    ),
    WellnessActivity(
        id="self_compassion_break",
        title="Khoảng dừng tự trắc ẩn khi bạn thấy quá mệt hoặc tự trách",
        category="reflection",
        duration_minutes=5,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("emotional_clarity", "calm_mind", "social_connection"),
        target_audiences=("Người cô đơn", "Phụ huynh", "Mọi đối tượng"),
        short_description="Thực hành 3 bước tự vỗ về của Kristin Neff giúp dịu bớt áp lực tự phê phán.",
        guide_steps=(
            "Đặt nhẹ tay lên ngực hoặc ôm nhẹ hai cánh tay để tạo cảm giác ấm áp an toàn.",
            "Thừa nhận: 'Khoảnh khắc này thật sự không dễ dàng với mình.'",
            "Nhớ rằng khó khăn là phần chung của con người — mình không hề đơn độc khi thấy mệt.",
            "Gửi cho chính mình 1 lời tử tế như cách bạn sẽ nói với người thân yêu nhất.",
        ),
        video_url="https://www.youtube.com/watch?v=11U0h0DPu7k",
        sort_order=64,
    ),
    WellnessActivity(
        id="gratitude_two_things",
        title="Ghi nhận 2 điều nhỏ đã nâng đỡ mình hôm nay",
        category="reflection",
        duration_minutes=5,
        energy_required="medium",
        intensity="gentle",
        needs_tags=("emotional_clarity", "daily_rhythm"),
        target_audiences=("Mọi đối tượng", "Người mới bắt đầu"),
        short_description="Nhìn lại hai khoảnh khắc nhỏ có ích để cân bằng lại thiên kiến tiêu cực của não bộ.",
        guide_steps=(
            "Nhớ lại 1 điều rất nhỏ hôm nay khiến bạn thấy dễ chịu (ly nước ấm, tia nắng, bản nhạc...).",
            "Ghi nhận 1 nỗ lực dù rất nhỏ của chính bạn hôm nay (dù chỉ là đã bước qua ngày mệt mỏi).",
            "Không cần ép phải vui — chỉ cần công nhận những điều có thật ấy.",
        ),
        video_url="https://www.youtube.com/watch?v=WPPPFqsECz0",
        sort_order=66,
    ),
    WellnessActivity(
        id="warm_water_pause",
        title="Uống một ngụm nước ấm và thả lỏng vai 3 phút",
        category="rest_social",
        duration_minutes=3,
        energy_required="low",
        intensity="ultra_gentle",
        needs_tags=("sleep_rest", "daily_rhythm", "calm_mind"),
        target_audiences=("Mọi đối tượng", "Người kiệt sức", "Phụ huynh"),
        short_description="Tạm dừng mọi đầu việc trong 3 phút để chăm sóc nhu cầu cơ bản nhất của cơ thể.",
        guide_steps=(
            "Rót một ly nước ấm hoặc trà thảo mộc không caffeine.",
            "Cảm nhận hơi ấm qua lòng bàn tay và uống chậm từng ngụm nhỏ.",
            "Hạ hai vai xuống và cho phép mình không làm gì thêm trong 2–3 phút này.",
        ),
        video_url="https://www.youtube.com/watch?v=inpok4MKVLM",
        sort_order=70,
    ),
    WellnessActivity(
        id="kind_message_friend",
        title="Nhắn một lời hỏi thăm ngắn cho người bạn tin cậy",
        category="rest_social",
        duration_minutes=5,
        energy_required="medium",
        intensity="gentle",
        needs_tags=("social_connection", "emotional_clarity"),
        target_audiences=("Người cô đơn", "Sinh viên", "Mọi đối tượng"),
        short_description="Mở lại một sợi dây kết nối ấm áp, nhỏ gọn mà không cần phải nói chuyện quá dài.",
        guide_steps=(
            "Nghĩ tới 1 người bạn hoặc người thân khiến bạn cảm thấy an toàn, không bị phán xét.",
            "Gửi một tin nhắn thật ngắn: 'Dạo này cậu ổn không? Tự nhiên nhớ tới cậu.'",
            "Không cần đặt kỳ vọng họ trả lời ngay — hành động chủ động kết nối đã rất đáng quý.",
        ),
        video_url="https://www.youtube.com/watch?v=8KkKuTCFvzI",
        sort_order=72,
    ),
    WellnessActivity(
        id="boundary_check",
        title="Đặt một ranh giới nhỏ để bảo vệ năng lượng tuần này",
        category="rest_social",
        duration_minutes=8,
        energy_required="medium",
        intensity="moderate",
        needs_tags=("social_connection", "daily_rhythm", "emotional_clarity"),
        target_audiences=("Nhân viên văn phòng", "Phụ huynh", "Người dễ cả nể"),
        short_description="Xác định 1 yêu cầu bạn có thể tạm hoãn hoặc từ chối lịch sự để tránh cạn pin.",
        guide_steps=(
            "Nhìn lại lịch trình tuần này và khoanh tròn 1 việc đang hút nhiều năng lượng nhất.",
            "Tự hỏi: 'Mình có thể dời, giảm phạm vi hoặc nhờ hỗ trợ việc này không?'",
            "Viết sẵn 1 câu phản hồi lịch sự, ngắn gọn (ví dụ: 'Tuần này mình khá kín lịch, mình xin phản hồi vào thứ Hai nhé').",
            "Tôn trọng giới hạn sức khỏe của chính mình cũng là cách chăm sóc những người xung quanh.",
        ),
        video_url="https://www.youtube.com/watch?v=rtsHUeiskjg",
        sort_order=74,
    ),
)

ACTIVITY_BY_ID: Dict[str, WellnessActivity] = {a.id: a for a in ACTIVITY_LIBRARY}


def serialize_exercise_row(row: WellnessExercise, *, duration_override: Optional[int] = None) -> Dict[str, Any]:
    """Chuyển bản ghi DB `WellnessExercise` thành dict đồng nhất cho API & FE."""
    dur = int(row.duration_minutes or 5)
    if duration_override is not None:
        dur = max(2, min(45, int(duration_override)))
    desc = row.short_description or ""
    return {
        "id": row.id,
        "title": row.title,
        "category": row.category,
        "duration_minutes": dur,
        "energy_required": row.energy_required,
        "effort_level": row.energy_required,
        "intensity": row.intensity,
        "target_audiences": list(row.target_audiences_json or ["Mọi đối tượng"]),
        "needs_tags": list(row.needs_tags_json or ["calm_mind"]),
        "short_description": desc,
        "description_vi": desc,
        "guide_steps": list(row.guide_steps_json or []),
        "video_url": row.video_url,
        "is_active": bool(row.is_active),
        "sort_order": int(row.sort_order or 100),
        "status": "pending",
    }


def sync_seed_exercises_to_db(db: Session) -> int:
    """Idempotent seed: chèn các bài tập mặc định chưa có vào `wellness_exercises`,
    KHÔNG ghi đè bài tập mà Admin đã chỉnh sửa."""
    existing_ids = {row[0] for row in db.query(WellnessExercise.id).all()}
    now = utc_now()
    inserted = 0
    for act in ACTIVITY_LIBRARY:
        if act.id in existing_ids:
            continue
        db.add(
            WellnessExercise(
                id=act.id,
                title=act.title,
                category=act.category,
                duration_minutes=act.duration_minutes,
                energy_required=act.energy_required,
                intensity=act.intensity,
                target_audiences_json=list(act.target_audiences),
                needs_tags_json=list(act.needs_tags),
                short_description=act.short_description,
                guide_steps_json=list(act.guide_steps),
                video_url=act.video_url,
                is_active=True,
                sort_order=act.sort_order,
                created_at=now,
                updated_at=now,
            )
        )
        inserted += 1
    if inserted > 0:
        db.commit()
    return inserted


def list_library_dicts(
    db: Optional[Session] = None,
    *,
    include_inactive: bool = False,
) -> List[Dict[str, Any]]:
    """Trả toàn bộ kho bài tập (ưu tiên đọc từ DB `wellness_exercises` để phản ánh chỉnh sửa của Admin)."""
    if db is not None:
        try:
            q = db.query(WellnessExercise)
            if not include_inactive:
                q = q.filter(WellnessExercise.is_active.is_(True))
            rows = q.order_by(WellnessExercise.sort_order.asc(), WellnessExercise.created_at.asc()).all()
            if not rows:
                sync_seed_exercises_to_db(db)
                rows = q.order_by(WellnessExercise.sort_order.asc(), WellnessExercise.created_at.asc()).all()
            if rows:
                return [serialize_exercise_row(r) for r in rows]
        except Exception:
            pass
    return [a.to_dict() for a in ACTIVITY_LIBRARY]


def get_activity_dict(
    activity_id: str,
    db: Optional[Session] = None,
    *,
    duration_override: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    if db is not None:
        try:
            sync_seed_exercises_to_db(db)
            row = db.query(WellnessExercise).filter(WellnessExercise.id == activity_id).first()
            if row is not None:
                return serialize_exercise_row(row, duration_override=duration_override)
        except Exception:
            pass
    act = ACTIVITY_BY_ID.get(activity_id)
    return act.to_dict(duration_override=duration_override) if act else None


def select_activities_for_state(
    *,
    energy_level: int,
    available_minutes: int,
    needs: Sequence[str],
    exclude_ids: Sequence[str] = (),
    max_items: int = 3,
    db: Optional[Session] = None,
    local_hour: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Deterministically select 1-N vetted activities matching user's energy, time, needs & time-of-day."""
    time_ctx = get_time_of_day_context(local_hour)
    pref_ids = set(time_ctx["preferred_ids"])
    pref_cats = set(time_ctx["preferred_categories"])
    avoid_ids = set(time_ctx["avoid_ids"])

    pool = annotate_library_with_time_of_day(
        list_library_dicts(db, include_inactive=False),
        local_hour=time_ctx["local_hour"],
    )
    excluded = set(exclude_ids)
    allowed_energies = {"low"}
    if energy_level >= 3:
        allowed_energies.add("medium")
    if energy_level >= 4:
        allowed_energies.add("high")

    needs_set = set(needs or ("calm_mind", "daily_rhythm"))
    target_count = 1 if energy_level <= 1 else (2 if energy_level == 2 or available_minutes <= 10 else max_items)

    candidates = [
        a
        for a in pool
        if a["id"] not in excluded
        and a["energy_required"] in allowed_energies
        and int(a["duration_minutes"]) <= max(5, available_minutes)
    ]
    if not candidates:
        candidates = [a for a in pool if a["id"] not in excluded and a["energy_required"] == "low"]
    if not candidates:
        candidates = [a for a in pool if a["id"] not in excluded]

    def _score(act: Dict[str, Any]) -> tuple[int, int, int]:
        tag_overlap = len(needs_set.intersection(act.get("needs_tags") or []))
        gentle_bonus = 2 if (energy_level <= 2 and act.get("intensity") == "ultra_gentle") else 0
        act_id = act.get("id", "")
        if act_id in avoid_ids:
            time_bonus = -3
        elif act_id in pref_ids:
            time_bonus = 3
        elif act.get("category") in pref_cats:
            time_bonus = 1
        else:
            time_bonus = 0
        dur = int(act.get("duration_minutes") or 5)
        duration_fit = -abs(dur - min(available_minutes, 10))
        return (tag_overlap + gentle_bonus + time_bonus, duration_fit, -dur)

    ranked = sorted(candidates, key=_score, reverse=True)

    selected: List[Dict[str, Any]] = []
    used_categories: set[str] = set()
    total_time = 0
    for act in ranked:
        if len(selected) >= target_count:
            break
        if len(selected) > 0 and act["category"] in used_categories and len(ranked) > target_count:
            continue
        dur = int(act.get("duration_minutes") or 5)
        if len(selected) > 0 and total_time + dur > max(available_minutes, 12):
            continue
        selected.append(dict(act))
        used_categories.add(act["category"])
        total_time += dur

    if not selected and ranked:
        selected.append(dict(ranked[0]))

    return selected


def recommend_exercises_for_topics(
    db: Optional[Session],
    *,
    topics: Sequence[str],
    exclude_ids: Sequence[str] = (),
    limit: int = 2,
) -> List[Dict[str, Any]]:
    """Chọn 1-N bài tập bám sát chủ đề (giấc ngủ, công việc, học tập, lo âu, cô đơn...)."""
    pool = list_library_dicts(db, include_inactive=False)
    excluded = set(exclude_ids)
    topic_norm = {str(t).strip().lower() for t in topics if str(t).strip()}

    preferred_ids: List[str] = []
    if topic_norm & {"sleep", "sleep_body", "giấc ngủ", "mất ngủ"}:
        preferred_ids.extend(["breath_478_sleep", "pmr_sleep_release", "screen_off_winddown", "body_scan_micro"])
    if topic_norm & {"work", "stress_load", "công việc", "áp lực", "burnout"}:
        preferred_ids.extend(["work_shutdown_ritual", "box_breathing_4444", "neck_shoulder_stretch", "desk_eye_neck_release"])
    if topic_norm & {"study", "học tập", "thi cử"}:
        preferred_ids.extend(["exam_nerve_reset", "pomodoro_calm_15", "box_breathing_4444"])
    if topic_norm & {"loneliness", "social_connection", "cô đơn", "kết nối"}:
        preferred_ids.extend(["self_compassion_break", "kind_message_friend", "one_line_checkin"])
    if topic_norm & {"emotional_balance", "anxiety", "lo âu", "căng thẳng"}:
        preferred_ids.extend(["breath_446", "grounding_54321", "physiological_sigh_2m", "brain_dump_paper"])
    if topic_norm & {"energy_motivation", "physical_health", "mệt mỏi"}:
        preferred_ids.extend(["warm_water_pause", "gentle_yoga_desk_8", "mindful_walk_10", "sunlight_morning_reset"])

    by_id = {a["id"]: a for a in pool}
    out: List[Dict[str, Any]] = []
    seen: set[str] = set(excluded)
    for pid in preferred_ids:
        if pid in by_id and pid not in seen:
            out.append(dict(by_id[pid]))
            seen.add(pid)
            if len(out) >= limit:
                return out

    # Fallback thêm bài nhẹ nhàng phổ biến nếu chưa đủ số lượng
    for act in pool:
        if act["id"] not in seen:
            out.append(dict(act))
            seen.add(act["id"])
            if len(out) >= limit:
                break
    return out
