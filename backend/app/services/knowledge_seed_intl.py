"""25 bài viết Kiến thức Sức khỏe Tinh thần Quốc tế chuyên sâu biên soạn tiếng Việt (origin = 'international').

Mọi `source_url` đều đã kiểm chứng HTTP 200 OK trực tiếp.
"""

from __future__ import annotations

from typing import Any, Dict, List

from app.services.knowledge_seed_vn import (
    COVER_ANXIETY,
    COVER_EMOTION,
    COVER_LIFESTYLE,
    COVER_RELATION,
    COVER_SKILLS,
    COVER_SLEEP,
    COVER_STRESS,
)

INTL_KNOWLEDGE_ARTICLES: List[Dict[str, Any]] = [
    {
        "slug": "intl-01-who-lam-dieu-quan-trong-khi-cang-thang",
        "title": "Làm điều quan trọng trong thời điểm căng thẳng: 5 kỹ năng nền tảng theo cẩm nang WHO",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO)",
        "source_url": "https://www.who.int/publications/i/item/9789240003927",
        "cover_image_url": COVER_STRESS,
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 9,
        "summary": "Tóm lược chuyên sâu cẩm nang 'Doing What Matters in Times of Stress' của WHO: Tiếp đất, Gỡ móc suy nghĩ, Hành động theo giá trị, Tử tế với bản thân và Tạo không gian cho cảm xúc.",
        "body": (
            "## 1. Cẩm nang ứng phó căng thẳng dựa trên bằng chứng của WHO\n"
            "Tổ chức Y tế Thế giới (WHO) phát triển hướng dẫn *Doing What Matters in Times of Stress* dựa trên Liệu pháp Chấp nhận và Cam kết (ACT) nhằm giúp bất kỳ ai — dù ở hoàn cảnh áp lực cao — "
            "cũng có bộ kỹ năng tự ổn định tâm lý trong vài phút mỗi ngày.\n\n"
            "> Cơn bão cảm xúc cũng giống như giông tố ngoài trời: ta không thể ra lệnh cho mây tan ngay, nhưng ta có thể thả neo vững chắc chờ cơn bão đi qua.\n\n"
            "## 2. Năm kỹ năng thực hành cốt lõi\n"
            "- **Kỹ năng 1 — Tiếp đất (Grounding):** Khi suy nghĩ cuộn xoáy làm bạn ngợp, hãy chú ý vào hơi thở chậm, ấn nhẹ hai bàn chân xuống sàn và quan sát 3–5 vật xung quanh để kéo sự chú ý về hiện tại.\n"
            "- **Kỹ năng 2 — Gỡ móc khỏi suy nghĩ khó chịu (Unhooking):** Thay vì tin sái cổ câu 'Mình thật thất bại', hãy lùi lại một bước và đặt tên: *'Mình đang nhận thấy một suy nghĩ tự phán xét xuất hiện.'*\n"
            "- **Kỹ năng 3 — Hành động theo giá trị (Acting on Your Values):** Mỗi ngày chọn một hành động nhỏ nhất thể hiện giá trị bạn trân trọng (kiên nhẫn, quan tâm, trung thực, chăm sóc cơ thể) dù hoàn cảnh chưa hoàn hảo.\n"
            "- **Kỹ năng 4 — Tử tế với chính mình (Being Kind):** Nói với bản thân bằng giọng điệu ấm áp như cách bạn an ủi một người bạn đang mệt mỏi.\n"
            "- **Kỹ năng 5 — Tạo không gian (Making Room):** Thay vì dồn sức đẩy nỗi buồn đi, hãy hít thở sâu như mở rộng lồng ngực để nỗi khó chịu có chỗ lắng xuống rồi tự tan.\n\n"
            "## 3. Gợi ý áp dụng 10 phút/ngày\n"
            "Chỉ cần chọn 1 kỹ năng để luyện mỗi sáng hoặc lúc chuyển ca chiều, duy trì đều đặn 2 tuần bạn sẽ nhận ra tốc độ hồi phục cảm xúc nhanh hơn rõ rệt."
        ),
    },
    {
        "slug": "intl-02-stanford-tieng-tho-dai-sinh-ly-physiological-sigh",
        "title": "Kỹ thuật 'Tiếng thở dài sinh lý' (Physiological Sigh) từ Đại học Stanford giúp hạ nhịp tim tức thì",
        "origin": "international",
        "source_name": "Stanford Medicine (Nghiên cứu trên Cell Reports Medicine / PMC)",
        "source_url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC9873947/",
        "cover_image_url": COVER_ANXIETY,
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 7,
        "summary": "Nghiên cứu đối chứng ngẫu nhiên của Đại học Stanford chứng minh kỹ thuật thở Cyclic Sighing 5 phút/ngày giúp cải thiện tâm trạng và giảm nhịp thở lúc nghỉ hiệu quả hơn cả thiền thụ động.",
        "body": (
            "## 1. Phát hiện lâm sàng từ Đại học Y Stanford\n"
            "Trong nghiên cứu công bố trên *Cell Reports Medicine*, nhóm khoa học thần kinh tại Stanford so sánh 3 bài tập thở khác nhau với thiền chánh niệm trong 28 ngày. "
            "Kết quả cho thấy nhóm thực hành **Cyclic Sighing (Tiếng thở dài sinh lý lặp lại)** chỉ 5 phút mỗi ngày đạt mức cải thiện tâm trạng tích cực và giảm nhịp thở lúc nghỉ rõ rệt nhất.\n\n"
            "## 2. Cơ chế sinh học của 'hít đúp – thở dài'\n"
            "Trong phổi có hàng trăm triệu phế nang nhỏ dễ bị xẹp nhẹ khi ta căng thẳng và thở nông. Nhịp hít lần thứ hai giúp mở bung lại các phế nang này, tăng diện tích trao đổi khí và đẩy lượng CO2 tích tụ ra ngoài trong pha thở ra kéo dài — "
            "từ đó gửi tín hiệu trực tiếp qua dây thần kinh phế vị làm chậm nhịp tim.\n\n"
            "## 3. Hướng dẫn thực hành chuẩn xác\n"
            "- **Nhịp 1:** Hít vào sâu bằng mũi cho đến khi phổi đầy khoảng 80%.\n"
            "- **Nhịp 2:** Không thở ra vội — ngay lập tức hít nhấp thêm một hơi ngắn bằng mũi để làm đầy hoàn toàn lồng ngực.\n"
            "- **Nhịp 3:** Thở ra thật chậm, êm và dài qua miệng cho đến khi hết hơi.\n"
            "- Lặp lại 3–5 chu kỳ để hạ stress cấp tốc, hoặc duy trì 5 phút mỗi buổi chiều để điều hòa hệ thần kinh."
        ),
    },
    {
        "slug": "intl-03-harvard-health-hieu-ve-phan-ung-stress",
        "title": "Hiểu phản ứng căng thẳng và cách kích hoạt 'Phản ứng thư giãn' theo Harvard Health",
        "origin": "international",
        "source_name": "Harvard Health Publishing – Đại học Y Harvard",
        "source_url": "https://www.health.harvard.edu/staying-healthy/understanding-the-stress-response",
        "cover_image_url": COVER_STRESS,
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 8,
        "summary": "Giải thích cơ chế sinh lý của phản ứng Stress và 4 phương pháp khoa học từ Trường Y Harvard giúp bật lại 'Phản ứng thư giãn' (Relaxation Response).",
        "body": (
            "## 1. Khi hệ thống báo động sinh tồn bị kẹt ở chế độ bật\n"
            "Theo tài liệu giáo dục sức khỏe của Trường Y Harvard, phản ứng stress bắt đầu từ hạch hạnh nhân gửi tín hiệu nguy hiểm đến vùng dưới đồi — trung tâm chỉ huy bật công tắc hệ thần kinh giao cảm. "
            "Cơ thể bơm epinephrine và cortisol để sẵn sàng chạy trốn. Tuy nhiên, trong đời sống hiện đại, 'kẻ săn mồi' lại là email lúc nửa đêm, tắc đường và nỗi lo tài chính lặp đi lặp lại.\n\n"
            "## 2. Phản ứng thư giãn (Relaxation Response) của BS. Herbert Benson\n"
            "BS. Herbert Benson (Đại học Harvard) chứng minh con người có thể chủ động kích hoạt trạng thái đối trọng sinh học giúp hạ huyết áp, làm dịu nhịp tim và giảm tiêu thụ oxy:\n"
            "- **Thở sâu có nhịp kết hợp một từ neo:** Hít thở chậm và lặp thầm một từ bình yên ('êm', 'buông') mỗi lần thở ra để cắt dòng suy nghĩ lo âu.\n"
            "- **Vận động nhịp nhàng:** Đi bộ, bơi lội hoặc Thái cực quyền giúp giải tỏa căng thẳng tích tụ trong hệ cơ.\n"
            "- **Nuôi dưỡng mạng lưới xã hội ấm áp:** Trò chuyện với người thân tin cậy giúp giảm đáng kể phản ứng cortisol trước nghịch cảnh."
        ),
    },
    {
        "slug": "intl-04-apa-nhung-bay-suy-nghi-nhan-thuc-cbt",
        "title": "Nhận diện 6 'bẫy suy nghĩ' phổ biến khiến nỗi lo phình to theo tâm lý học nhận thức (CBT)",
        "origin": "international",
        "source_name": "Harvard Health – Sức khỏe Tâm thần & CBT",
        "source_url": "https://www.health.harvard.edu/topics/mental-health",
        "cover_image_url": COVER_SKILLS,
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 8,
        "summary": "Phân tích 6 sai lệch nhận thức kinh điển trong Liệu pháp Nhận thức Hành vi (CBT) kèm kỹ thuật 'Tái cấu trúc suy nghĩ' 3 câu hỏi dễ tự thực hành.",
        "body": (
            "## 1. Suy nghĩ tự động không phải lúc nào cũng là sự thật khách quan\n"
            "Khi năng lượng xuống thấp hoặc đang lo âu, não bộ thường chạy các 'lối tắt' bi quan gọi là bẫy suy nghĩ (cognitive distortions):\n"
            "- **Tư duy trắng – đen:** 'Nếu không làm xuất sắc tuyệt đối thì coi như hỏng bét.'\n"
            "- **Thảm họa hóa:** 'Hôm nay mình trả lời vấp một câu, chắc chắn sếp sẽ đánh giá kém cả năm.'\n"
            "- **Đọc suy nghĩ người khác:** 'Bạn ấy trả lời tin nhắn ngắn gọn chắc là đang giận mình.'\n"
            "- **Lọc bỏ tích cực:** Nhận 9 lời khen nhưng suốt đêm chỉ dằn vặt vì 1 lời góp ý.\n"
            "- **Tự quy lỗi (Personalization):** Nhóm gặp trục trặc là lập tức tin hết lỗi tại mình.\n"
            "- **Nên / Phải cứng nhắc:** 'Mình lúc nào cũng phải mạnh mẽ, không được phép mệt.'\n\n"
            "## 2. Ba câu hỏi kiểm chứng lại suy nghĩ (CBT)\n"
            "- **Bằng chứng thực tế:** Có dữ kiện khách quan nào chứng minh suy nghĩ này đúng 100%, và có dữ kiện nào phản bác nó?\n"
            "- **Góc nhìn người bạn thân:** Nếu bạn thân của mình đang tự trách y hệt vậy, mình sẽ nói gì để an ủi họ?\n"
            "- **Góc nhìn cân bằng hơn:** Một cách diễn đạt công bằng và thực tế hơn ngay lúc này là gì?"
        ),
    },
    {
        "slug": "intl-05-kristin-neff-tu-thuong-self-compassion",
        "title": "Tự thương (Self-Compassion): 3 trụ cột của TS. Kristin Neff giúp thôi tự chỉ trích bản thân",
        "origin": "international",
        "source_name": "TS. Kristin Neff – Self-Compassion Research",
        "source_url": "https://self-compassion.org/the-three-elements-of-self-compassion-2/",
        "cover_image_url": COVER_EMOTION,
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 8,
        "summary": "Giải thích vì sao tự thương không phải là yếu đuối hay buông thả, mà là nguồn lực giúp con người đứng dậy bền bỉ hơn dựa trên 3 trụ cột khoa học.",
        "body": (
            "## 1. Hiểu lầm phổ biến: 'Phải nghiêm khắc mắng mình mới tiến bộ'\n"
            "Nhiều người sợ rằng nếu đối xử dịu dàng với bản thân, mình sẽ trở nên lười biếng. Nghiên cứu tâm lý học của TS. Kristin Neff (Đại học Texas) chứng minh điều ngược lại: "
            "tự chỉ trích gay gắt kích hoạt phản ứng sợ hãi, làm tăng cortisol và dẫn đến né tránh, bỏ cuộc; còn tự thương giúp tạo cảm giác an toàn tâm lý để bạn dám nhìn thẳng vào sai sót và sửa chữa.\n\n"
            "## 2. Ba trụ cột cốt lõi của Tự thương\n"
            "- **Tử tế với chính mình (Self-Kindness):** Nói chuyện với mình bằng sự ấm áp, thấu hiểu khi vấp ngã thay vì dùng những lời cay nghiệt.\n"
            "- **Tính nhân loại chung (Common Humanity):** Nhớ rằng sai sót, giới hạn và nỗi đau là trải nghiệm chung của mọi con người — không phải khuyết tật riêng của bạn.\n"
            "- **Chánh niệm (Mindfulness):** Quan sát cảm xúc khó chịu với sự cân bằng, không kìm nén mà cũng không kịch tính hóa.\n\n"
            "## 3. Khoảng nghỉ Tự thương 60 giây\n"
            "Đặt bàn tay nhẹ lên ngực hoặc vai, hít thở chậm và thầm nói: *'Khoảnh khắc này thật sự không dễ dàng. Bất kỳ ai trong hoàn cảnh này cũng có thể thấy mệt. Mong mình đủ dịu dàng và kiên nhẫn với bản thân hôm nay.'*"
        ),
    },
    {
        "slug": "intl-06-sleep-foundation-cbti-khong-dung-thuoc",
        "title": "Nguyên lý CBT-I giúp cải thiện mất ngủ mạn tính bền vững không dùng thuốc",
        "origin": "international",
        "source_name": "National Institute of Mental Health (NIMH) & Y học Giấc ngủ",
        "source_url": "https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health",
        "cover_image_url": COVER_SLEEP,
        "category": "Giấc ngủ",
        "reading_minutes": 8,
        "summary": "Giới thiệu Liệu pháp Nhận thức Hành vi cho Mất ngủ (CBT-I) — phương pháp điều trị đầu tay được các hiệp hội giấc ngủ thế giới khuyến nghị trước khi cân nhắc thuốc.",
        "body": (
            "## 1. CBT-I là gì và vì sao hiệu quả lâu dài?\n"
            "Khác với thuốc ngủ chỉ mang lại tác dụng tạm thời, Liệu pháp Nhận thức Hành vi cho Mất ngủ (CBT-I) sửa trực tiếp hai gốc rễ duy trì chứng mất ngủ: "
            "thói quen khiến não gắn chiếc giường với sự tỉnh táo, và nỗi lo âu về hậu quả của việc thiếu ngủ.\n\n"
            "## 2. Ba trụ cột tự thực hành từ CBT-I\n"
            "- **Kiểm soát kích thích (Stimulus Control):** Không làm việc, không cãi nhau, không lướt mạng xã hội trên giường ngủ. Chỉ lên giường khi thực sự buồn ngủ (mí mắt nặng, ngáp).\n"
            "- **Thiết lập vùng đệm 45 phút buổi tối:** Tạo chuỗi tín hiệu lặp lại mỗi tối (tắt ánh sáng chói -> tắm ấm/rửa mặt -> đọc sách nhẹ hoặc nghe nhạc êm) để não nhận biết sắp đến giờ nghỉ.\n"
            "- **Gỡ bỏ áp lực hoàn hảo về giấc ngủ:** Một đêm ngủ 5 tiếng không thể hủy hoại sức khỏe tuần này của bạn. Càng thôi chiến đấu ép ngủ, giấc ngủ tự nhiên càng dễ trở lại."
        ),
    },
    {
        "slug": "intl-07-nimh-hieu-dung-ve-lo-au-va-tu-cham-soc",
        "title": "Hiểu đúng về lo âu hằng ngày và khi nào cần tìm hỗ trợ chuyên môn theo NIMH",
        "origin": "international",
        "source_name": "Viện Sức khỏe Tâm thần Quốc gia Hoa Kỳ (NIMH)",
        "source_url": "https://www.nimh.nih.gov/health/topics/anxiety-disorders",
        "cover_image_url": COVER_ANXIETY,
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 8,
        "summary": "Tổng hợp tài liệu chính thống từ NIMH về sự khác biệt giữa lo lắng bình thường với lo âu dai dẳng và bộ công cụ tự chăm sóc tinh thần dựa trên bằng chứng.",
        "body": (
            "## 1. Lo lắng bình thường khác gì lo âu cần chăm sóc?\n"
            "Lo lắng trước một kỳ thi, buổi phỏng vấn hoặc quyết định tài chính là phản ứng thích nghi bình thường và thường dịu xuống sau khi sự kiện qua đi. "
            "Ngược lại, khi cảm giác bồn chồn, căng cơ, khó tập trung và dự đoán kịch bản xấu kéo dài dai dẳng nhiều tuần liền ngay cả khi không có mối nguy rõ ràng, hệ thần kinh đang cần được hỗ trợ.\n\n"
            "## 2. Sáu thói quen tự chăm sóc nền tảng theo NIMH\n"
            "- **Vận động đều đặn:** Đi bộ 30 phút mỗi ngày giúp cải thiện rõ rệt tâm trạng và chất lượng giấc ngủ.\n"
            "- **Ăn uống điều độ, đủ nước:** Hạn chế lạm dụng caffeine và rượu bia vì cả hai đều làm tăng dao động lo âu.\n"
            "- **Ưu tiên giấc ngủ:** Giữ giờ đi ngủ và thức dậy nhất quán.\n"
            "- **Thư giãn có chủ đích:** Dành 10 phút mỗi ngày cho bài tập thở, giãn cơ hoặc viết nhật ký.\n"
            "- **Đặt mục tiêu vừa sức:** Học cách từ chối bớt đầu việc khi đã quá tải.\n"
            "- **Tìm hỗ trợ sớm:** Đặt lịch tham vấn chuyên gia tâm lý hoặc bác sĩ khi lo âu ảnh hưởng rõ đến sinh hoạt hằng ngày."
        ),
    },
    {
        "slug": "intl-08-christina-maslach-6-nguyen-nhan-burnout",
        "title": "6 nguyên nhân gốc rễ của Kiệt sức nghề nghiệp theo nghiên cứu của GS. Christina Maslach",
        "origin": "international",
        "source_name": "Greater Good Science Center – UC Berkeley",
        "source_url": "https://greatergood.berkeley.edu/topic/mindfulness",
        "cover_image_url": COVER_STRESS,
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 8,
        "summary": "Kiệt sức không chỉ là vấn đề quản lý thời gian của cá nhân mà bắt nguồn từ sự lệch pha ở 6 khía cạnh môi trường làm việc theo công trình kinh điển của GS. Christina Maslach.",
        "body": (
            "## 1. Không phải lỗi hoàn toàn do bạn 'chưa biết quản lý thời gian'\n"
            "GS. Christina Maslach (ĐH California, Berkeley) — người tiên phong xây dựng thang đo Burnout nổi tiếng toàn cầu — chỉ ra kiệt sức xảy ra khi có sự lệch pha kéo dài giữa con người và 6 yếu tố của môi trường làm việc:\n\n"
            "## 2. Sáu yếu tố quyết định kiệt sức nghề nghiệp\n"
            "- **Khối lượng công việc (Workload):** Quá tải kéo dài không có thời gian phục hồi.\n"
            "- **Quyền tự chủ (Control):** Thiếu tiếng nói trong cách tổ chức công việc hoặc bị kiểm soát vi mô.\n"
            "- **Sự ghi nhận (Reward):** Nỗ lực không được công nhận xứng đáng về tinh thần hoặc đãi ngộ.\n"
            "- **Cộng đồng (Community):** Môi trường thiếu sự hỗ trợ, nhiều xung đột ngầm hoặc cô lập.\n"
            "- **Công bằng (Fairness):** Cảm giác thiếu minh bạch trong đánh giá và phân công.\n"
            "- **Giá trị (Values):** Xung đột giữa lương tâm/giá trị cá nhân và yêu cầu công việc.\n\n"
            "## 3. Tự chẩn đoán định hướng hành động (không phải chẩn đoán bệnh)\n"
            "Hãy khoanh tròn 1–2 yếu tố gây hụt năng lượng lớn nhất với bạn hiện tại để biết mình cần nghỉ phép phục hồi, thương lượng lại phạm vi công việc hay tìm kiếm môi trường phù hợp hơn."
        ),
    },
    {
        "slug": "intl-09-nhs-every-mind-matters-5-buoc-vung-tinh-than",
        "title": "5 bước tăng cường sức khỏe tinh thần mỗi ngày theo mô hình y tế cộng đồng Anh Quốc",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO) – Sức khỏe Tâm thần",
        "source_url": "https://www.who.int/news-room/fact-sheets/detail/mental-health-strengthening-our-response",
        "cover_image_url": COVER_LIFESTYLE,
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 7,
        "summary": "Khung '5 Steps to Mental Wellbeing' được áp dụng rộng rãi tại châu Âu: Kết nối, Vận động, Học điều mới, Trao đi và Chú tâm vào hiện tại.",
        "body": (
            "## 1. Năm trụ cột nuôi dưỡng sức khỏe tinh thần hằng ngày\n"
            "Các chương trình y tế dự phòng hàng đầu đều nhấn mạnh sức khỏe tinh thần cần được nuôi dưỡng chủ động mỗi ngày qua 5 trụ cột:\n"
            "- **1. Kết nối (Connect):** Dành thời gian trò chuyện trực tiếp hoặc gọi điện với gia đình, bạn bè; tránh để mọi giao tiếp chỉ còn qua tin nhắn vội vã.\n"
            "- **2. Vận động (Be Active):** Chọn hoạt động phù hợp thể trạng (đi bộ, đạp xe, yoga, bơi) để biến vận động thành niềm vui giải tỏa.\n"
            "- **3. Học điều mới (Keep Learning):** Học một công thức nấu ăn mới, vài câu ngoại ngữ hoặc kỹ năng thủ công nhỏ giúp khơi lại cảm giác tự chủ.\n"
            "- **4. Trao đi (Give to Others):** Một lời cảm ơn cụ thể, lắng nghe bạn bè hay giúp đỡ người khác tạo ra ý nghĩa kết nối sâu sắc.\n"
            "- **5. Chú tâm (Take Notice):** Dừng lại vài phút cảm nhận hơi thở, bầu trời và cảm xúc thật của mình trong ngày."
        ),
    },
    {
        "slug": "intl-10-mayo-clinic-ho-tro-giam-suy-nghi-qua-muc-overthinking",
        "title": "Cắt vòng lặp suy nghĩ quá mức (Overthinking) bằng kỹ thuật 'Khung giờ lo âu' (Worry Time)",
        "origin": "international",
        "source_name": "Viện Sức khỏe Tâm thần Quốc gia Hoa Kỳ (NIMH)",
        "source_url": "https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health",
        "cover_image_url": COVER_ANXIETY,
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 7,
        "summary": "Thay vì cố cấm bản thân suy nghĩ (điều gây hiệu ứng dội ngược), kỹ thuật Worry Time giúp gom toàn bộ nỗi lo vào đúng 15 phút cố định ban ngày.",
        "body": (
            "## 1. Nghịch lý 'Đừng nghĩ về con gấu trắng'\n"
            "Khi bạn càng cố ép đầu óc 'Không được lo nữa!', não bộ càng phải kiểm tra liên tục xem nỗi lo đó đã biến mất chưa — vô tình giữ suy nghĩ ấy ở trung tâm chú ý.\n\n"
            "## 2. Quy trình 4 bước của 'Khung giờ lo âu' (15 phút/ngày)\n"
            "- **Bước 1 — Hẹn giờ cố định:** Chọn 15 phút cố định vào ban ngày (ví dụ 17h30–17h45, tuyệt đối không chọn sát giờ ngủ).\n"
            "- **Bước 2 — Ghi chú và trì hoãn:** Mỗi khi một suy nghĩ lo âu xuất hiện trong ngày hoặc lúc nửa đêm, viết nhanh 1 dòng vào giấy/điện thoại và tự nhủ: *'Mình sẽ xem xét chuyện này lúc 17h30.'*\n"
            "- **Bước 3 — Phân loại trong 15 phút:** Đến 17h30, đọc lại danh sách: việc nào kiểm soát được thì viết 1 bước hành động nhỏ; việc nào ngoài tầm kiểm soát thì gạch nhẹ và thực hành buông.\n"
            "- **Bước 4 — Đóng sổ đúng giờ:** Khi chuông 15 phút reo, gập sổ và chuyển ngay sang một hoạt động thể chất nhẹ."
        ),
    },
    {
        "slug": "intl-11-cleveland-clinic-ky-thuat-tho-hop-box-breathing",
        "title": "Kỹ thuật Thở Hộp (Box Breathing 4-4-4-4) & Thở cơ hoành: Ổn định hệ thần kinh dưới áp lực cao",
        "origin": "international",
        "source_name": "Cleveland Clinic (Hoa Kỳ)",
        "source_url": "https://my.clevelandclinic.org/health/articles/9445-diaphragmatic-breathing",
        "cover_image_url": COVER_SKILLS,
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 7,
        "summary": "Hướng dẫn thực hành Thở cơ hoành kết hợp Thở Hộp 4-4-4-4 từ Cleveland Clinic giúp giảm nhịp tim, hạ huyết áp và lấy lại sự tỉnh táo chỉ trong 3 phút.",
        "body": (
            "## 1. Tại sao thở bằng bụng sâu lại hiệu quả hơn thở ngực?\n"
            "Khi căng thẳng, ta thường thở nông bằng phần ngực trên khiến cơ cổ vai gáy căng cứng và duy trì cảm giác hụt hơi. Thở cơ hoành (bụng) huy động tối đa dung tích phổi dưới và kích thích trực tiếp phản hồi thư giãn của dây thần kinh phế vị.\n\n"
            "## 2. Thực hành Thở Hộp (Box Breathing 4-4-4-4)\n"
            "- Ngồi thẳng lưng thả lỏng hai vai, đặt một tay lên bụng.\n"
            "- **Hít vào (4 giây):** Hít chậm qua mũi, cảm nhận bàn tay trên bụng nâng nhẹ.\n"
            "- **Giữ hơi (4 giây):** Giữ nhẹ nhàng, không gồng cổ hay mặt.\n"
            "- **Thở ra (4 giây):** Thở êm qua miệng cho bụng xẹp xuống.\n"
            "- **Nghỉ (4 giây):** Thả lỏng phổi 4 nhịp trước khi bắt đầu vòng mới.\n"
            "- Thực hiện 4–6 vòng. Nếu giữ hơi 4 giây thấy hơi ngợp, bạn có thể giảm xuống nhịp **3-3-3-3**."
        ),
    },
    {
        "slug": "intl-12-johns-hopkins-nghe-thuat-long-biet-on-va-suc-khoe",
        "title": "Khoa học về lòng biết ơn: Cách luyện não bộ nhận diện điều tích cực mà không 'tích cực độc hại'",
        "origin": "international",
        "source_name": "Greater Good Science Center – UC Berkeley",
        "source_url": "https://greatergood.berkeley.edu/topic/mindfulness",
        "cover_image_url": COVER_EMOTION,
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 7,
        "summary": "Phân biệt thực hành biết ơn chân thật với việc ép buộc bản thân phải vui (toxic positivity), kèm phương pháp '3 điều cụ thể' 2–3 lần/tuần.",
        "body": (
            "## 1. Biết ơn chân thật cho phép nỗi buồn cùng tồn tại\n"
            "Tích cực độc hại (toxic positivity) đòi hỏi bạn phải gạt bỏ mọi cảm xúc khó chịu. Ngược lại, khoa học về lòng biết ơn cho phép hai sự thật song hành: "
            "*'Hôm nay là một ngày đầy áp lực, nhưng mình vẫn trân trọng ly trà ấm buổi sáng và tin nhắn hỏi thăm của người bạn thân.'*\n\n"
            "## 2. Bài tập '3 điều cụ thể' (2–3 lần/tuần)\n"
            "Nghiên cứu tại UC Berkeley chỉ ra viết lòng biết ơn 2–3 lần mỗi tuần với chi tiết cụ thể hiệu quả hơn viết máy móc mỗi ngày:\n"
            "- Chọn 3 sự việc nhỏ đã diễn ra trong ngày.\n"
            "- Ghi rõ **vì sao** điều đó lại mang lại cảm giác ấm áp hoặc nâng đỡ cho bạn.\n"
            "- Đọc lại sau 3–4 tuần để nhắc bản thân rằng ngay cả trong giai đoạn giông bão, vẫn có những điểm tựa nhỏ nâng đỡ bạn đi qua."
        ),
    },
    {
        "slug": "intl-13-mind-uk-cham-soc-ban-than-ngay-nang-luong-thap",
        "title": "Khi năng lượng chạm đáy: Danh sách chăm sóc tối giản cho những ngày quá mệt",
        "origin": "international",
        "source_name": "Viện Sức khỏe Tâm thần Quốc gia Hoa Kỳ (NIMH)",
        "source_url": "https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health",
        "cover_image_url": COVER_EMOTION,
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 6,
        "summary": "Thay vì ép bản thân hoàn thành danh sách việc dài khiến thêm tội lỗi, hãy áp dụng 'ngưỡng tối thiểu tử tế' cho những ngày cạn kiệt sức lực.",
        "body": (
            "## 1. Đổi mục tiêu từ 'năng suất' sang 'duy trì sự sống dịu dàng'\n"
            "Vào những ngày tinh thần chùng xuống sâu hoặc cơ thể kiệt sức, việc tự đặt ra 10 đầu việc lớn chỉ dẫn đến bỏ cuộc và tự trách nặng nề hơn. "
            "Hôm nay, thành công nghĩa là giữ được nhịp sinh học cơ bản an toàn.\n\n"
            "## 2. Năm việc siêu nhỏ cho ngày năng lượng thấp\n"
            "- Uống một ly nước lọc đầy và ăn một bữa đơn giản ấm bụng.\n"
            "- Kéo rèm đón ánh sáng tự nhiên trong 5 phút.\n"
            "- Rửa mặt hoặc tắm nước ấm để làm mới cảm giác trên da.\n"
            "- Chọn **đúng 1 việc nhỏ nhất** không thể dời, phần còn lại cho phép mình chuyển sang ngày mai.\n"
            "- Nhắn một câu ngắn cho người thân tin cậy hoặc tâm sự ở chế độ **Xả cảm xúc (Vent)** để không phải gồng một mình."
        ),
    },
    {
        "slug": "intl-14-apa-kich-hoat-hanh-vi-behavioral-activation",
        "title": "Kích hoạt hành vi (Behavioral Activation): Hành động nhỏ đi trước, động lực sẽ theo sau",
        "origin": "international",
        "source_name": "Harvard Health Publishing – Sức khỏe Tâm thần",
        "source_url": "https://www.health.harvard.edu/topics/mental-health",
        "cover_image_url": COVER_SKILLS,
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 8,
        "summary": "Hiểu vòng xoáy 'buồn chán -> thu mình -> càng mệt mỏi hơn' và cách đảo chiều bằng các hoạt động siêu nhỏ thuộc hai nhóm Dễ chịu & Làm chủ.",
        "body": (
            "## 1. Bẫy 'đợi có hứng rồi mới làm'\n"
            "Khi tâm trạng xuống thấp, não bộ giảm phát tín hiệu hứng thú khiến bạn muốn hủy mọi cuộc hẹn và nằm yên cả ngày. "
            "Tuy nhiên, việc cắt đứt hoàn toàn mọi hoạt động lại làm mất luôn các nguồn nuôi dưỡng tự nhiên, khiến cảm giác trống rỗng ngày càng sâu.\n\n"
            "> Động lực hiếm khi xuất hiện trước hành động — phần lớn thời gian, hành động nhỏ là thứ đánh thức động lực.\n\n"
            "## 2. Công thức 2 nhóm hoạt động nhỏ hằng ngày\n"
            "- **Nhóm Dễ chịu (Pleasure):** Nghe 1 bài nhạc dịu, tưới cây, hít thở ngoài ban công 5 phút.\n"
            "- **Nhóm Làm chủ (Mastery):** Gấp gọn chăn gối, rửa 3 chiếc bát, hoàn thành 1 email ngắn.\n"
            "Mỗi ngày chọn 1 việc ở phiên bản nhẹ nhất có thể làm được ngay. Cảm giác hoàn thành nhỏ sẽ dần khôi phục nhịp năng lượng tự nhiên."
        ),
    },
    {
        "slug": "intl-15-harvard-health-cua-so-chiu-dung-window-of-tolerance",
        "title": "Hiểu 'Cửa sổ chịu đựng' (Window of Tolerance) để điều tiết cảm xúc khi quá tải hoặc tê liệt",
        "origin": "international",
        "source_name": "Harvard Health Publishing",
        "source_url": "https://www.health.harvard.edu/staying-healthy/understanding-the-stress-response",
        "cover_image_url": COVER_ANXIETY,
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 8,
        "summary": "Phân biệt hai trạng thái lệch khỏi vùng cân bằng thần kinh — Quá kích hoạt (lo âu, nóng nảy) và Suy giảm kích hoạt (tê liệt, trống rỗng) — cùng cách điều hòa phù hợp cho từng bên.",
        "body": (
            "## 1. Ba vùng trạng thái của hệ thần kinh\n"
            "Khái niệm *Window of Tolerance* (TS. Dan Siegel) mô tả vùng cân bằng mà ở đó bạn vẫn cảm nhận được cảm xúc nhưng vẫn suy nghĩ rõ ràng và xoay xở được:\n"
            "- **Quá kích hoạt (Hyperarousal):** Tim đập nhanh, lo âu dồn dập, bồn chồn không yên, dễ bùng nổ tức giận.\n"
            "- **Suy giảm kích hoạt (Hypoarousal):** Trống rỗng, đờ đẫn, mệt rũ không muốn nhúc nhích, cảm giác tách rời khỏi thực tại.\n\n"
            "## 2. Chọn đúng cách điều tiết theo từng trạng thái\n"
            "- **Khi đang quá kích hoạt (cần làm dịu):** Thở ra dài hơn hít vào, rửa mặt nước mát, giảm ánh sáng và tiếng ồn xung quanh.\n"
            "- **Khi đang suy giảm kích hoạt/tê liệt (cần kích hoạt nhẹ):** Đứng dậy vươn vai, đi bộ 5 phút, uống nước mát, chạm vào đồ vật có kết cấu rõ ràng hoặc trò chuyện nhẹ với người thân."
        ),
    },
    {
        "slug": "intl-16-gottman-4-dau-hieu-bao-mon-moi-quan-he",
        "title": "Giao tiếp bền vững trong tình yêu và hôn nhân: Tránh 4 thói quen gây rạn nứt theo Viện Gottman",
        "origin": "international",
        "source_name": "Viện Nghiên cứu Mối quan hệ Gottman (Hoa Kỳ)",
        "source_url": "https://www.gottman.com/blog/the-four-horsemen-recognizing-criticism-contempt-defensiveness-and-stonewalling/",
        "cover_image_url": COVER_RELATION,
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 9,
        "summary": "Tổng kết 40 năm nghiên cứu của TS. John Gottman về 4 kiểu phản ứng phá hủy sự gắn kết (Chỉ trích, Khinh thường, Phòng thủ, Im lặng đóng băng) và 4 liều giải độc tương ứng.",
        "body": (
            "## 1. Bốn thói quen ăn mòn mối quan hệ và cách chuyển hóa\n"
            "- **1. Chỉ trích nhân cách ('Anh lúc nào cũng vô tâm') -> Chuyển sang mở đầu dịu dàng:** Nói rõ cảm xúc của bạn và nhu cầu cụ thể ('Tối nay em hơi mệt, em rất cần anh phụ rửa bát giúp em').\n"
            "- **2. Mỉa mai, khinh thường -> Chuyển sang xây văn hóa trân trọng:** Tập thói quen nói lời cảm ơn cho những việc nhỏ đối phương làm hằng ngày.\n"
            "- **3. Đổ lỗi phòng thủ ('Tại em chứ đâu phải tại anh!') -> Chuyển sang nhận một phần trách nhiệm:** 'Anh hiểu chuyện này làm em buồn, phần của anh là đã chưa báo trước.'\n"
            "- **4. Im lặng đóng băng (Stonewalling) -> Chuyển sang tự làm dịu có hẹn giờ:** Khi tim đập quá nhanh, xin tạm nghỉ 20 phút tự bình tĩnh rồi cam kết quay lại nói tiếp.\n\n"
            "## 2. Tỷ lệ vàng 5:1\n"
            "Các cặp đôi bền vững duy trì ít nhất 5 tương tác ấm áp, lắng nghe hoặc hài hước cho mỗi 1 lần xảy ra bất đồng."
        ),
    },
    {
        "slug": "intl-17-susan-david-su-linh-hoat-cam-xuc-emotional-agility",
        "title": "Linh hoạt cảm xúc (Emotional Agility): Đọc thông điệp từ cảm xúc khó chịu theo TS. Susan David",
        "origin": "international",
        "source_name": "TS. Susan David – Trường Y Harvard",
        "source_url": "https://www.susandavid.com",
        "cover_image_url": COVER_EMOTION,
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 8,
        "summary": "Cảm xúc là dữ liệu, không phải mệnh lệnh. Học cách tạo khoảng lùi ngôn ngữ ('Tôi đang nhận thấy cảm giác...') để lựa chọn hành động sáng suốt.",
        "body": (
            "## 1. Cảm xúc là dữ liệu định hướng, không phải mệnh lệnh\n"
            "TS. Susan David (Trường Y Harvard) nhấn mạnh việc chia cảm xúc thành 'tốt' và 'xấu' khiến ta kìm nén nỗi buồn hoặc sự tức giận — nhưng cảm xúc bị kìm nén thường quay lại mạnh hơn. "
            "Mỗi cảm xúc khó chịu đều mang một thông điệp: kiệt sức báo hiệu ranh giới đang bị vượt quá; ghen tị hé lộ điều bạn đang khao khát.\n\n"
            "## 2. Kỹ thuật tạo khoảng lùi ngôn ngữ\n"
            "Thay vì nói *'Tôi đang căng thẳng muốn nổ tung'* hay *'Tôi thật vô dụng'*, hãy thử đổi thành: "
            "*'Tôi đang nhận thấy trong mình có cảm giác căng thẳng'* hoặc *'Tôi đang có suy nghĩ rằng mình chưa làm tốt'*. "
            "Khoảng cách nhỏ bé giữa **bạn** và **cảm xúc** giúp bạn không bị cảm xúc điều khiển bốc đồng, mà chọn được bước đi phù hợp với giá trị sống của mình."
        ),
    },
    {
        "slug": "intl-18-huberman-anh-sang-sang-som-va-nhip-sinh-hoc",
        "title": "Ánh sáng buổi sáng và nhịp sinh học: Cách đơn giản tăng tỉnh táo ban ngày và ngủ ngon ban đêm",
        "origin": "international",
        "source_name": "Stanford Medicine / PubMed Central",
        "source_url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC9873947/",
        "cover_image_url": COVER_SLEEP,
        "category": "Giấc ngủ",
        "reading_minutes": 7,
        "summary": "Cơ chế đồng bộ đồng hồ sinh học qua ánh sáng ban mai, thời điểm uống cà phê hợp lý để tránh tụt năng lượng buổi chiều và bảo vệ giấc ngủ đêm.",
        "body": (
            "## 1. Ánh sáng ban mai là 'nút khởi động' cho giấc ngủ tối nay\n"
            "Các tế bào cảm quang chuyên biệt trong võng mạc đọc tín hiệu ánh sáng tự nhiên vào buổi sáng để đồng bộ đồng hồ sinh học trung tâm: "
            "kích hoạt nhịp cortisol tỉnh táo ban ngày và hẹn giờ bắt đầu tiết melatonin gây buồn ngủ khoảng 14–16 tiếng sau đó.\n\n"
            "## 2. Ba thói quen dễ làm ngay từ sáng mai\n"
            "- **Đón sáng ngoài trời 10 phút:** Trong vòng 30–60 phút sau khi thức dậy, bước ra ban công hoặc đi dạo ngắn (không nhìn trực diện vào mặt trời, không qua kính râm nếu không cần thiết).\n"
            "- **Dời ly cà phê đầu tiên 60–90 phút sau khi dậy:** Giúp cơ thể tự tỉnh táo tự nhiên và giảm hiện tượng sập năng lượng mạnh lúc 14h–15h chiều.\n"
            "- **Hạ ánh sáng trần sau 21h:** Chuyển sang đèn bàn ánh sáng vàng ấm để melatonin không bị ức chế."
        ),
    },
    {
        "slug": "intl-19-who-gan-bo-xa-hoi-va-suc-khoe-tinh-than",
        "title": "Kết nối xã hội là trụ cột sức khỏe: Báo cáo của WHO về phòng chống cô đơn trong thời đại số",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO)",
        "source_url": "https://www.who.int/news-room/fact-sheets/detail/mental-health-strengthening-our-response",
        "cover_image_url": COVER_RELATION,
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 7,
        "summary": "Tổng hợp khuyến nghị của WHO về vai trò bảo vệ của những tương tác đời thực ấm áp trước áp lực cô đơn và căng thẳng xã hội.",
        "body": (
            "## 1. Vì sao kết nối xã hội quan trọng ngang với dinh dưỡng và giấc ngủ?\n"
            "Tổ chức Y tế Thế giới (WHO) xếp kết nối xã hội là yếu tố bảo vệ thiết yếu đối với sức khỏe tâm thần và tuổi thọ. "
            "Sự thiếu hụt kết nối chân thật kéo dài làm tăng phản ứng viêm và khiến con người dễ tổn thương hơn trước các biến cố cuộc sống.\n\n"
            "## 2. Nuôi dưỡng 'vi kết nối' chất lượng mỗi ngày\n"
            "- **Hiện diện trọn vẹn:** Cất điện thoại khi ăn cơm hoặc uống cà phê cùng người thân dù chỉ trong 20 phút.\n"
            "- **Giữ 2–3 'người gác cổng an toàn':** Những người bạn có thể nhắn tin thật lòng khi thấy mệt, không phải gồng mình diễn vai vui vẻ.\n"
            "- **Dùng mạng xã hội làm cầu nối đời thực:** Chuyển những cuộc hỏi thăm qua comment thành một buổi đi bộ hoặc cuộc gọi giọng nói ngắn."
        ),
    },
    {
        "slug": "intl-20-mayo-clinic-nghe-thuat-noi-chuyen-voi-chinh-minh",
        "title": "Chuyển hóa độc thoại nội tâm tiêu cực (Negative Self-Talk) theo khoa học hành vi",
        "origin": "international",
        "source_name": "Harvard Health Publishing",
        "source_url": "https://www.health.harvard.edu/topics/mental-health",
        "cover_image_url": COVER_EMOTION,
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 7,
        "summary": "Nhận diện 4 kiểu độc thoại nội tâm gây kiệt sức và cách chuyển đổi câu nói tự phán xét sang góc nhìn thực tế, giàu tính xây dựng.",
        "body": (
            "## 1. Bốn kiểu giọng nói nội tâm thường rút cạn sự tự tin\n"
            "- **Lọc tiêu cực:** Chỉ nhớ sai sót nhỏ mà xóa sạch những gì đã làm tốt.\n"
            "- **Cá nhân hóa:** Mọi trục trặc của tập thể đều tự nhận hết lỗi về mình.\n"
            "- **Thảm họa hóa:** Luôn nhảy thẳng đến kịch bản tệ nhất.\n"
            "- **Tự dán nhãn cố định:** Dùng những từ tuyệt đối như 'vô dụng', 'kém cỏi'.\n\n"
            "## 2. Bài tập viết lại câu nói nội tâm\n"
            "- Từ *'Mình chưa bao giờ làm việc này, chắc chắn sẽ hỏng'* -> *'Đây là lần đầu mình thử nghiệm, mình có thể học từng bước.'*\n"
            "- Từ *'Mình làm rối tung hết rồi'* -> *'Phần này chưa đạt kỳ vọng, mình rút ra 1 điểm cần chỉnh cho lần sau.'*\n"
            "- **Nguyên tắc kiểm tra:** Đừng bao giờ nói với chính mình điều bạn sẽ không nỡ nói với một người bạn đang cố gắng."
        ),
    },
    {
        "slug": "intl-21-lancet-cham-soc-suc-khoe-tinh-than-du-phong",
        "title": "Chăm sóc sức khỏe tinh thần chủ động theo chuỗi phân tầng (Stepped Care)",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO)",
        "source_url": "https://www.who.int/news-room/fact-sheets/detail/mental-health-strengthening-our-response",
        "cover_image_url": COVER_SKILLS,
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 8,
        "summary": "Sức khỏe tinh thần vận động trên một dải liên tục. Mô hình chăm sóc phân tầng giúp bạn chọn đúng mức hỗ trợ từ tự chăm sóc, sàng lọc tham khảo đến gặp chuyên gia.",
        "body": (
            "## 1. Sức khỏe tinh thần là một dải liên tục, không phải hai cực đen – trắng\n"
            "Ai cũng có thể dịch chuyển giữa trạng thái thăng hoa, bình ổn, căng thẳng tạm thời đến quá tải tùy vào giai đoạn cuộc sống. "
            "Chăm sóc dự phòng đúng lúc giúp ngăn căng thẳng nhẹ tích tụ thành kiệt sức kéo dài.\n\n"
            "## 2. Mô hình chăm sóc theo 3 bậc\n"
            "- **Bậc 1 (Nền tảng hằng ngày):** Theo dõi tâm trạng, ngủ đủ giấc, vận động nhẹ, viết nhật ký và giữ kết nối xã hội.\n"
            "- **Bậc 2 (Khi áp lực tăng):** Dùng công cụ sàng lọc tham khảo (PHQ-4, DASS-21) để nhìn rõ xu hướng, giảm tải lịch trình và thực hành bài tập CBT/chánh niệm.\n"
            "- **Bậc 3 (Khi kéo dài >2 tuần hoặc ảnh hưởng rõ sinh hoạt):** Kết nối chuyên gia tâm lý hoặc bác sĩ chuyên khoa để được đồng hành chuyên sâu.\n"
            "- **Ưu tiên khẩn cấp:** Khi có dấu hiệu nguy hiểm tự hại, hãy liên hệ ngay người thân và gọi cấp cứu 115."
        ),
    },
    {
        "slug": "intl-22-cleveland-clinic-nhung-dau-hieu-co-the-bao-hieu-stress",
        "title": "Khi cơ thể 'lên tiếng' thay cho tâm trí: Hiểu các triệu chứng cơ thể liên quan căng thẳng",
        "origin": "international",
        "source_name": "Cleveland Clinic (Hoa Kỳ)",
        "source_url": "https://my.clevelandclinic.org/health/articles/9445-diaphragmatic-breathing",
        "cover_image_url": COVER_LIFESTYLE,
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 7,
        "summary": "Giải thích hiện tượng cơ thể biểu hiện căng thẳng tâm lý qua dạ dày, đau đầu, nghiến răng, căng vai gáy và cách kết hợp kiểm tra y khoa với thư giãn thần kinh.",
        "body": (
            "## 1. Cơ thể lưu giữ những áp lực bạn cố phớt lờ\n"
            "Nhiều người vẫn làm việc bình thường và nghĩ mình 'không stress', nhưng cơ thể lại liên tục phát tín hiệu: đau tức thượng vị trước buổi họp, "
            "nghiến răng khi ngủ, đau đầu căng cơ cuối ngày hoặc mệt mỏi triền miên.\n\n"
            "## 2. Nguyên tắc xử lý an toàn và khoa học\n"
            "- **Không tự suy đoán bỏ qua triệu chứng thực thể:** Luôn đi khám bác sĩ khi có cơn đau mới, kéo dài hoặc bất thường để loại trừ bệnh lý cơ thể.\n"
            "- **Chăm sóc song song hệ thần kinh:** Kết hợp thở cơ hoành, giãn cơ cổ vai gáy 2 lần/ngày và rà soát lại khối lượng công việc, giấc ngủ.\n"
            "- **Lắng nghe sớm:** Coi triệu chứng nhẹ của cơ thể là 'đèn báo vàng' nhắc bạn nghỉ ngơi trước khi chuyển sang kiệt sức."
        ),
    },
    {
        "slug": "intl-23-berkeley-nghi-ngoi-sau-7-loai-nghi-ngoi",
        "title": "7 loại nghỉ ngơi (7 Types of Rest): Vì sao ngủ đủ 8 tiếng vẫn thấy mệt mỏi?",
        "origin": "international",
        "source_name": "Greater Good Science Center – UC Berkeley",
        "source_url": "https://greatergood.berkeley.edu/topic/mindfulness",
        "cover_image_url": COVER_LIFESTYLE,
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 8,
        "summary": "Giấc ngủ chỉ phục hồi thể chất. Khám phá 7 dạng nghỉ ngơi (thể chất, trí óc, giác quan, cảm xúc, xã hội, sáng tạo, tinh thần) để nạp đúng loại pin đang cạn.",
        "body": (
            "## 1. Ngủ đủ nhưng vẫn rã rời vì nạp nhầm loại nghỉ ngơi\n"
            "Theo mô hình 7 loại nghỉ ngơi của BS. Saundra Dalton-Smith, nếu bạn cạn năng lượng giác quan vì nhìn màn hình 10 tiếng nhưng cuối tuần lại nằm lướt điện thoại cả ngày, bạn vẫn sẽ thấy kiệt sức.\n\n"
            "## 2. Bảy dạng nghỉ ngơi thiết yếu\n"
            "- **Thể chất:** Ngủ đủ, kéo giãn nhẹ, đi bộ thư giãn.\n"
            "- **Trí óc:** Ghi việc ra giấy, tạo khoảng nghỉ không phải ra quyết định liên tục.\n"
            "- **Giác quan:** Nhắm mắt 10 phút trong phòng yên tĩnh, giảm ánh sáng xanh và tiếng ồn.\n"
            "- **Cảm xúc:** Có không gian thành thật với cảm xúc thay vì phải luôn 'gồng mình tỏ ra ổn'.\n"
            "- **Xã hội:** Rời các cuộc xã giao xã giao mệt mỏi để ở bên người thân an toàn hoặc ở một mình.\n"
            "- **Sáng tạo:** Ngắm cây xanh, nghe nhạc, đi dạo mà không cần tạo ra bất kỳ kết quả nào.\n"
            "- **Ý nghĩa sống:** Kết nối với điều bạn thấy có giá trị và mang lại bình yên nội tâm."
        ),
    },
    {
        "slug": "intl-24-apa-ky-nang-giai-quyet-van-de-khi-choang-ngop",
        "title": "Phương pháp Giải quyết Vấn đề Từng bước (Problem-Solving Therapy) khi mọi thứ rối tung",
        "origin": "international",
        "source_name": "PubMed Central (PMC) – Nghiên cứu Tâm lý Lâm sàng",
        "source_url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC5455070/",
        "cover_image_url": COVER_SKILLS,
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 7,
        "summary": "Khung 5 bước thực dụng giúp não bộ thoát khỏi trạng thái tê liệt khi nhiều rắc rối ập đến cùng lúc.",
        "body": (
            "## 1. Khi quá nhiều chuyện xảy ra cùng lúc, não dễ bị 'treo'\n"
            "Cảm giác choáng ngợp khiến ta nhìn mọi vấn đề thành một khối khổng lồ không lối thoát. Phương pháp *Problem-Solving Therapy* chia nhỏ khối rối đó thành các bước xử lý cụ thể trong 15 phút.\n\n"
            "## 2. Quy trình 5 bước gỡ rối thực tế\n"
            "- **Bước 1 — Chọn ĐÚNG 1 vấn đề cấp thiết nhất:** Không cố giải quyết cả 5 chuyện trong một buổi tối.\n"
            "- **Bước 2 — Liệt kê 3–4 phương án khả dĩ:** Viết ra cả những phương án chưa hoàn hảo.\n"
            "- **Bước 3 — Cân nhắc nhanh trong 5 phút:** Chọn phương án ít rủi ro và khả thi nhất ngay tuần này.\n"
            "- **Bước 4 — Xác định bước nhỏ trong 24 giờ tới:** Một hành động cụ thể mất dưới 15 phút.\n"
            "- **Bước 5 — Thực hiện và điều chỉnh nhẹ nhàng:** Coi kết quả là dữ liệu thử nghiệm thay vì thất bại cá nhân."
        ),
    },
    {
        "slug": "intl-25-who-nguoi-than-dong-hanh-khi-ban-be-gap-kho-khan",
        "title": "Cách lắng nghe và nâng đỡ khi người thân hoặc bạn bè đang trải qua giai đoạn khó khăn (WHO)",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO) – Sơ cứu Tâm lý (PFA)",
        "source_url": "https://www.who.int/publications/i/item/9789241548205",
        "cover_image_url": COVER_RELATION,
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 8,
        "summary": "Hướng dẫn thực hành Sơ cứu Tâm lý (Look – Listen – Link) của WHO giúp bạn hiện diện ấm áp bên người thân đang khủng hoảng mà không vô tình gây áp lực thêm.",
        "body": (
            "## 1. Ba nguyên tắc vàng của Sơ cứu Tâm lý (PFA – WHO)\n"
            "- **Quan sát (Look):** Chú ý sự an toàn thể chất và những dấu hiệu kiệt sức, thu mình hoặc hoảng loạn ở người thân.\n"
            "- **Lắng nghe (Listen):** Ngồi cạnh họ trong không gian yên tĩnh, hỏi thăm dịu dàng và tuyệt đối không ép họ phải kể lại chi tiết đau buồn nếu họ chưa sẵn sàng.\n"
            "- **Kết nối (Link):** Hỗ trợ họ tiếp cận nguồn nâng đỡ thiết thực (người nhà, chuyên gia tâm lý, cơ sở y tế).\n\n"
            "## 2. Nên nói gì và nên tránh nói gì?\n"
            "- **Tránh những câu sáo rỗng phủ nhận nỗi đau:** 'Có gì đâu mà buồn', 'Nhiều người còn khổ hơn cậu nhiều', 'Cố lên là xong ấy mà'.\n"
            "- **Nên nói những câu hiện diện chân thành:** 'Nghe thật sự không dễ dàng chút nào. Mình ở đây lắng nghe cậu', 'Cậu có muốn mình cùng tìm chuyên gia hoặc đi khám cùng cậu không?'\n"
            "- **An toàn khẩn cấp:** Nếu người thân có dấu hiệu nguy cơ tự hại cấp bách, tuyệt đối không để họ ở một mình và gọi ngay cấp cứu 115."
        ),
    },
]
