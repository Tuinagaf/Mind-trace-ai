"""Kho 50 bài viết Kiến thức Sức khỏe Tinh thần chuẩn mực (25 Việt Nam + 25 Quốc tế).

Mục tiêu kép:
1. Làm nguồn tri thức chuẩn xác cho hệ thống Knowledge RAG (`knowledge_rag.py`) giúp Trợ lý AI
   đưa ra phản hồi có chiều sâu, giàu căn cứ khoa học, tuyệt đối không chẩn đoán hay kê đơn.
2. Hiển thị trực tiếp trong tab "Tài liệu & Kiến thức" tại Cộng đồng (Web & Mobile) và trang
   Thư viện Kiến thức để người dùng và chuyên gia chủ động tra cứu.

Tất cả bài viết tuân thủ nguyên tắc phi chẩn đoán, tôn trọng ranh giới y khoa và khuyến nghị
kết nối chuyên gia hoặc cơ sở y tế uy tín (cấp cứu 115 khi khẩn cấp).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.knowledge import KnowledgeArticle


KNOWLEDGE_ARTICLES_SEED: List[Dict[str, Any]] = [
    # =========================================================================
    # PHẦN I — 25 BÀI BÁO & TÀI LIỆU UY TÍN TẠI VIỆT NAM (origin = "vietnam")
    # =========================================================================
    {
        "slug": "vn-01-nhan-dien-cang-thang-keo-dai-bach-mai",
        "title": "Nhận diện căng thẳng kéo dài và cách cân bằng nhịp sống hằng ngày",
        "origin": "vietnam",
        "source_name": "Viện Sức khỏe Tâm thần – BV Bạch Mai",
        "source_url": "https://nimh.gov.vn",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 5,
        "summary": "Tổng hợp cách phân biệt áp lực ngắn hạn với căng thẳng mạn tính ảnh hưởng đến giấc ngủ, tim mạch và khả năng tập trung, kèm các bước hạ tải an toàn.",
        "body": (
            "Nguồn tham khảo: Viện Sức khỏe Tâm thần Quốc gia – Bệnh viện Bạch Mai.\n\n"
            "1. Căng thẳng kéo dài là gì?\n"
            "Căng thẳng (stress) ở mức vừa phải giúp cơ thể tỉnh táo xử lý công việc. Tuy nhiên, khi áp lực công việc, "
            "học tập hoặc mâu thuẫn kéo dài nhiều tuần mà không có khoảng nghỉ phục hồi, hệ thần kinh giao cảm liên tục "
            "tiết cortisol và adrenaline khiến cơ thể rơi vào trạng thái quá tải.\n\n"
            "2. Dấu hiệu thường gặp cần chú ý\n"
            "- Cơ thể: đau mỏi vai gáy, căng đầu vùng thái dương, hồi hộp, khó vào giấc hoặc tỉnh giấc lúc 2–3 giờ sáng.\n"
            "- Tâm lý: dễ cáu gắt, hay quên chi tiết nhỏ, mất hứng thú với những hoạt động từng yêu thích, đầu óc quay cuồng.\n\n"
            "3. Thực hành hạ tải hằng ngày\n"
            "- Chia nhỏ công việc thành khối 25–45 phút và xen kẽ 5 phút đứng dậy vươn vai, nhìn xa.\n"
            "- Tập thở bụng chậm 4 giây hít vào – 6 giây thở ra trong 3–5 phút vào cuối buổi chiều để hạ nhịp tim.\n"
            "- Giữ khung giờ ngủ cố định, hạn chế tin tức tiêu cực hoặc đọc tin nhắn công việc 60 phút trước khi ngủ.\n\n"
            "4. Khi nào nên gặp chuyên gia?\n"
            "Nếu trạng thái kiệt sức, mất ngủ hoặc lo âu kéo dài trên 2 tuần và ảnh hưởng rõ đến sinh hoạt hằng ngày, "
            "bạn nên đặt lịch tham vấn cùng chuyên gia tâm lý hoặc bác sĩ chuyên khoa tâm thần tại cơ sở y tế uy tín."
        ),
    },
    {
        "slug": "vn-02-cham-soc-suc-khoe-tam-than-vi-thanh-nien-unicef-vn",
        "title": "Sức khỏe tâm thần học đường ở tuổi vị thành niên: Lắng nghe trước khi khuyên bảo",
        "origin": "vietnam",
        "source_name": "UNICEF Việt Nam",
        "source_url": "https://www.unicef.org/vietnam/vi",
        "category": "Học đường & Gia đình",
        "reading_minutes": 6,
        "summary": "Góc nhìn từ nghiên cứu toàn diện của UNICEF Việt Nam về áp lực điểm số, kỳ vọng gia đình và cách tạo không gian an toàn cho học sinh, sinh viên.",
        "body": (
            "Nguồn tham khảo: UNICEF Việt Nam – Nghiên cứu sức khỏe tâm thần vị thành niên Việt Nam.\n\n"
            "1. Bối cảnh áp lực ở người trẻ Việt Nam\n"
            "Nhiều học sinh và sinh viên đối diện đồng thời với áp lực thi cử, so sánh đồng trang lứa trên mạng xã hội "
            "và kỳ vọng thành tích từ gia đình. Rào cản lớn nhất khiến các bạn ngại chia sẻ là nỗi sợ bị phán xét là "
            "'yếu đuối' hoặc 'chưa đủ cố gắng'.\n\n"
            "2. Nguyên tắc đồng hành an toàn\n"
            "- Lắng nghe không cắt lời: thừa nhận cảm giác mệt mỏi hay buồn bã của người trẻ là có thật trước khi bàn giải pháp.\n"
            "- Tránh so sánh với 'con nhà người ta': sự so sánh làm xói mòn lòng tự trọng và khiến người trẻ thu mình.\n"
            "- Ghi nhận nỗ lực thay vì chỉ nhìn vào điểm số cuối cùng.\n\n"
            "3. Tự chăm sóc dành cho học sinh, sinh viên\n"
            "- Xây dựng thời gian biểu có ít nhất 30 phút vận động hoặc sở thích cá nhân mỗi ngày.\n"
            "- Chia sẻ sớm với thầy cô tham vấn học đường, bạn thân tin cậy hoặc chuyên gia tâm lý khi thấy quá tải."
        ),
    },
    {
        "slug": "vn-03-ve-sinh-giac-ngu-cho-nguoi-hay-thuc-khuya-vinmec",
        "title": "Vệ sinh giấc ngủ khoa học: Khôi phục nhịp sinh học cho người hay mất ngủ",
        "origin": "vietnam",
        "source_name": "Hệ thống Y tế Vinmec",
        "source_url": "https://www.vinmec.com",
        "category": "Giấc ngủ",
        "reading_minutes": 5,
        "summary": "Hướng dẫn thực tế giúp ổn định đồng hồ sinh học, giảm tình trạng trằn trọc lúc nửa đêm và cải thiện chất lượng giấc ngủ sâu mà không lệ thuộc thuốc.",
        "body": (
            "Nguồn tham khảo: Hệ thống Y tế Vinmec – Chuyên khoa Nội thần kinh & Giấc ngủ.\n\n"
            "1. Vì sao càng cố ép ngủ càng khó ngủ?\n"
            "Khi nằm trên giường nhưng liên tục nhìn đồng hồ và lo lắng 'ngày mai sẽ mệt lả', não bộ chuyển sang trạng thái "
            "cảnh giác cao độ, làm ức chế melatonin tự nhiên.\n\n"
            "2. 6 thói quen vệ sinh giấc ngủ nền tảng\n"
            "- Thức dậy cùng một khung giờ cố định cả ngày thường lẫn cuối tuần để neo đồng hồ sinh học.\n"
            "- Đón ánh sáng tự nhiên 10–15 phút vào buổi sáng sớm.\n"
            "- Tránh caffeine (cà phê, trà đặc, nước tăng lực) sau 14 giờ chiều.\n"
            "- Hạ ánh sáng phòng và tắt màn hình điện thoại ít nhất 45–60 phút trước giờ ngủ.\n"
            "- Quy tắc 20 phút: nếu trằn trọc quá 20 phút, hãy rời giường sang ánh sáng dịu, đọc vài trang sách nhẹ hoặc "
            "thở chậm rồi quay lại khi thấy mí mắt nặng.\n"
            "- Ghi nhanh 3 việc cần làm ngày mai ra giấy trước khi lên giường để đầu óc không phải 'giữ hộ' suốt đêm."
        ),
    },
    {
        "slug": "vn-04-vuot-qua-ap-luc-dong-trang-lua-peer-pressure-vnexpress",
        "title": "Áp lực đồng trang lứa ở người trẻ: Thoát khỏi vòng xoáy so sánh trên mạng xã hội",
        "origin": "vietnam",
        "source_name": "VnExpress Sức khỏe",
        "source_url": "https://vnexpress.net/suc-khoe",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Phân tích cơ chế tâm lý của peer pressure và 4 bước chuyển hóa sự so sánh độc hại thành nhịp phát triển phù hợp với bản thân.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Tâm lý – VnExpress Sức khỏe.\n\n"
            "1. Bẫy so sánh 'hậu trường' của mình với 'sân khấu' của người khác\n"
            "Mạng xã hội thường chỉ phơi bày thành tựu rực rỡ nhất của bạn bè (lương cao, du lịch, khởi nghiệp thành công) "
            "mà ẩn đi những giai đoạn vất vả. Khi nhìn liên tục, não bộ dễ kết luận rằng 'chỉ mình đang tụt lại phía sau'.\n\n"
            "2. Dấu hiệu peer pressure đang rút cạn năng lượng\n"
            "- Cảm thấy bồn chồn, tự ti mỗi lần lướt mạng xã hội.\n"
            "- Chạy theo những mục tiêu lớn nhưng không thực sự biết bản thân có thích hay không.\n\n"
            "3. Cách thiết lập lại la bàn cá nhân\n"
            "- Thanh lọc bảng tin: tạm ẩn các tài khoản thường xuyên kích hoạt cảm giác bất an.\n"
            "- Chuyển sang so sánh dọc: đối chiếu bản thân hôm nay với chính mình 6 tháng trước.\n"
            "- Xác định 2 giá trị cốt lõi quan trọng nhất với bạn trong giai đoạn hiện tại (ví dụ: sức khỏe và kỹ năng chuyên môn)."
        ),
    },
    {
        "slug": "vn-05-phong-tranh-kiet-suc-nghe-nghiep-burnout-bo-y-te",
        "title": "Kiệt sức nghề nghiệp (Burnout): Nhận biết sớm 3 dấu hiệu cốt lõi nơi công sở",
        "origin": "vietnam",
        "source_name": "Cổng Thông tin Bộ Y tế & Sức khỏe Đời sống",
        "source_url": "https://suckhoedoisong.vn",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 6,
        "summary": "Cách phân biệt mệt mỏi thông thường với hội chứng kiệt sức nghề nghiệp kéo dài và các biện pháp phục hồi ranh giới công việc – cuộc sống.",
        "body": (
            "Nguồn tham khảo: Báo Sức khỏe & Đời sống – Cơ quan ngôn luận của Bộ Y tế.\n\n"
            "1. Ba biểu hiện đặc trưng của kiệt sức công việc\n"
            "- Cạn kiệt năng lượng kéo dài: ngủ cuối tuần vẫn thấy nặng nề, sáng thứ Hai cảm thấy choáng ngợp.\n"
            "- Tách rời cảm xúc với công việc: trở nên thờ ơ, hoài nghi hoặc dễ bực bội với đồng nghiệp, khách hàng.\n"
            "- Suy giảm cảm giác hiệu quả: làm việc nhiều giờ hơn nhưng hoàn thành ít hơn và hay nghi ngờ năng lực bản thân.\n\n"
            "2. Biện pháp phục hồi thực tế\n"
            "- Tạo nghi thức 'đóng máy' cuối ngày: tổng kết việc đã xong, tắt thông báo công việc sau giờ hành chính.\n"
            "- Thương lượng lại mức độ ưu tiên với quản lý: phân biệt rõ việc khẩn cấp thật sự với việc có thể dời lịch.\n"
            "- Tái nạp năng lượng ngoài màn hình: đi bộ 20 phút, nấu ăn, trò chuyện trực tiếp cùng bạn bè hoặc gia đình."
        ),
    },
    {
        "slug": "vn-06-giam-lo-au-cap-tinh-bang-tiep-dat-hcdc",
        "title": "Khi cơn lo âu bất chợt ập tới: Kỹ thuật tiếp đất và thở đều giúp bình tĩnh nhanh",
        "origin": "vietnam",
        "source_name": "Trung tâm Kiểm soát Bệnh tật TP.HCM (HCDC)",
        "source_url": "https://hcdc.vn",
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 4,
        "summary": "Hướng dẫn từng bước kỹ thuật 5-4-3-2-1 và điều hòa hơi thở khi tim đập nhanh, tay run hoặc đầu óc ngập tràn suy nghĩ lo âu.",
        "body": (
            "Nguồn tham khảo: Trung tâm Kiểm soát Bệnh tật TP.HCM (HCDC) – Tài liệu chăm sóc sức khỏe tinh thần cộng đồng.\n\n"
            "1. Chuyện gì xảy ra trong cơn lo âu?\n"
            "Khi não bộ nhận diện mối đe dọa (kể cả chỉ là suy nghĩ lo lắng về tương lai), cơ thể bật chế độ 'chiến đấu hoặc "
            "bỏ chạy': nhịp tim tăng, hơi thở nông, cơ vai siết chặt. Phản ứng này gây khó chịu nhưng sẽ tự dịu xuống nếu ta "
            "gửi tín hiệu an toàn ngược lại cho hệ thần kinh.\n\n"
            "2. Kỹ thuật tiếp đất 5-4-3-2-1 trong 2 phút\n"
            "- 5 thứ bạn nhìn thấy rõ xung quanh (màu tường, chiếc cốc, ánh đèn...).\n"
            "- 4 thứ bạn có thể chạm vào (mặt bàn mát, vải áo, bàn chân áp sàn).\n"
            "- 3 âm thanh bạn nghe thấy lúc này.\n"
            "- 2 mùi hương nhẹ quanh bạn.\n"
            "- 1 cảm giác dễ chịu hoặc một ngụm nước mát.\n\n"
            "3. Kết hợp thở ra dài hơn hít vào\n"
            "Hít chậm bằng mũi 4 nhịp, thở ra thật êm bằng miệng 6–8 nhịp, lặp lại 6 chu kỳ để kích hoạt dây thần kinh phế vị."
        ),
    },
    {
        "slug": "vn-07-suc-khoe-tinh-than-phu-nu-sau-sinh-bv-tam-than-tphcm",
        "title": "Chăm sóc tinh thần mẹ sau sinh: Phân biệt buồn sau sinh thoáng qua và cần hỗ trợ sớm",
        "origin": "vietnam",
        "source_name": "Bệnh viện Tâm thần TP.HCM",
        "source_url": "https://bvtt-tphcm.org.vn",
        "category": "Học đường & Gia đình",
        "reading_minutes": 6,
        "summary": "Nhận diện biến đổi nội tiết, thiếu ngủ và cảm giác cô đơn của mẹ bỉm sữa sau sinh, cùng vai trò nâng đỡ thiết thực của người bạn đời và gia đình.",
        "body": (
            "Nguồn tham khảo: Bệnh viện Tâm thần TP.HCM – Chuyên mục Sức khỏe tâm thần gia đình.\n\n"
            "1. Buồn sau sinh (Baby Blues) rất phổ biến\n"
            "Trong 1–2 tuần đầu sau sinh, sự thay đổi hormone đột ngột cộng với thiếu ngủ kéo dài khiến nhiều sản phụ dễ tủi thân, "
            "hay khóc và lo âu. Đây là phản ứng sinh học bình thường và thường dịu dần khi mẹ được nghỉ ngơi.\n\n"
            "2. Dấu hiệu cần sớm tìm sự đồng hành chuyên môn\n"
            "Nếu cảm giác buồn bã sâu, mất ngủ kể cả khi bé đã ngủ, tự trách bản thân hoặc mất kết nối kéo dài quá 2 tuần, "
            "mẹ không hề 'thiếu tình thương' — đó là tín hiệu cần được bác sĩ và chuyên gia tâm lý nâng đỡ kịp thời.\n\n"
            "3. Gia đình có thể giúp gì ngay hôm nay?\n"
            "- Chia ca trông bé để mẹ có ít nhất một giấc ngủ liền mạch 4–5 giờ.\n"
            "- Lắng nghe mẹ chia sẻ mà không chê trách hay áp đặt kinh nghiệm cũ.\n"
            "- Chủ động đồng hành cùng mẹ đi thăm khám sớm khi có dấu hiệu quá tải kéo dài."
        ),
    },
    {
        "slug": "vn-08-giao-tiep-hoa-giai-mau-thuan-the-he-gia-dinh-vn",
        "title": "Hóa giải khoảng cách thế hệ trong gia đình Việt: Nói ra nhu cầu mà không làm tổn thương nhau",
        "origin": "vietnam",
        "source_name": "Báo Tuổi Trẻ – Chuyên mục Tâm lý & Gia đình",
        "source_url": "https://tuoitre.vn",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 5,
        "summary": "Áp dụng cách nói 'Con cảm thấy...' (I-statement) giúp người trẻ và cha mẹ giảm tranh cãi gay gắt, xây dựng sự tôn trọng hai chiều.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Tâm lý Gia đình – Báo Tuổi Trẻ.\n\n"
            "1. Vì sao cha mẹ và con cái dễ hiểu lầm nhau?\n"
            "Cha mẹ Việt Nam thường thể hiện tình thương qua sự lo lắng, kiểm soát hoặc góp ý thẳng thắn. Ngược lại, thế hệ trẻ "
            "đề cao không gian riêng tư và quyền tự quyết. Khi hai ngôn ngữ yêu thương lệch pha, thiện chí dễ biến thành áp lực.\n\n"
            "2. Công thức giao tiếp giảm xung đột (I-statement)\n"
            "Thay vì nói 'Bố mẹ lúc nào cũng áp đặt con', hãy thử cấu trúc 3 phần:\n"
            "- Bối cảnh cụ thể: 'Khi câu chuyện chọn ngành được nhắc lại mỗi bữa cơm...'\n"
            "- Cảm xúc thật: '...con cảm thấy khá căng thẳng và sợ làm bố mẹ thất vọng.'\n"
            "- Đề nghị rõ ràng: 'Con muốn có một buổi tối cuối tuần ngồi trao đổi bình tĩnh để chia sẻ kế hoạch của con.'\n\n"
            "3. Chọn đúng thời điểm\n"
            "Tránh đối thoại chuyện nhạy cảm khi cả hai đang mệt hoặc vừa xảy ra tranh cãi; tạm dừng 20 phút giúp cảm xúc hạ nhiệt."
        ),
    },
    {
        "slug": "vn-09-can-bang-thoi-gian-man-hinh-va-suc-khoe-tam-tri-who-vn",
        "title": "Nghiện lướt màn hình ngắn và sự mệt mỏi não bộ: Cách thiết lập 'chế độ ăn thông tin' lành mạnh",
        "origin": "vietnam",
        "source_name": "WHO Việt Nam & Bộ Y tế",
        "source_url": "https://www.who.int/vietnam/vi",
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 5,
        "summary": "Lý giải vì sao lướt video ngắn liên tục trước khi ngủ gây phân tán chú ý và cạn kiệt dopamine, cùng thử thách 7 ngày giảm nhiễu số.",
        "body": (
            "Nguồn tham khảo: Tài liệu truyền thông sức khỏe tinh thần – WHO Việt Nam.\n\n"
            "1. Tác động của luồng thông tin dồn dập\n"
            "Mỗi lần lướt video ngắn hoặc đọc tin sốc liên tục, não bộ phải chuyển ngữ cảnh hàng chục lần mỗi phút. "
            "Hệ quả là dù nằm yên trên giường 2 tiếng, bạn vẫn thấy đầu óc rỗng tuếch, khó tập trung đọc tài liệu dài "
            "và dễ bứt rứt khi không cầm điện thoại.\n\n"
            "2. Thói quen 'giảm nhiễu số' thực tế\n"
            "- Tắt toàn bộ thông báo đẩy không khẩn cấp (mạng xã hội, tin khuyến mãi).\n"
            "- Đặt sạc điện thoại cách giường tối thiểu 2 mét và dùng đồng hồ báo thức rời.\n"
            "- Tạo 2 khung giờ 'không màn hình' mỗi ngày: 30 phút đầu sau khi thức dậy và 45 phút trước khi đi ngủ.\n"
            "- Thay hành động cầm điện thoại lúc chán bằng uống nước, hít thở sâu hoặc ghi chú nhanh cảm xúc."
        ),
    },
    {
        "slug": "vn-10-viet-nhat-ky-cam-xuc-giai-toa-ap-luc-tam-anh",
        "title": "Viết nhật ký cảm xúc (Expressive Writing): Giải tỏa gánh nặng nội tâm chỉ với 10 phút mỗi tối",
        "origin": "vietnam",
        "source_name": "Bệnh viện Đa khoa Tâm Anh",
        "source_url": "https://tamanhhospital.vn",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 5,
        "summary": "Cơ chế 'gọi tên để làm dịu' (Affect Labeling) giúp chuyển hóa cảm xúc rối bời trong hạch hạnh nhân sang vùng xử lý lý trí của vỏ não trước trán.",
        "body": (
            "Nguồn tham khảo: Hệ thống Bệnh viện Đa khoa Tâm Anh – Chuyên khoa Tâm lý.\n\n"
            "1. Vì sao viết ra lại nhẹ lòng hơn giữ trong đầu?\n"
            "Khi suy nghĩ chỉ xoay vòng trong tâm trí, chúng dễ phóng đại thành nỗi lo mơ hồ. Việc đặt tên chính xác cho cảm xúc "
            "('hôm nay mình thấy tủi thân và kiệt sức vì bị giao thêm việc sát giờ') giúp kích hoạt vỏ não trước trán và làm dịu "
            "phản ứng căng thẳng ở hệ viền.\n\n"
            "2. Ba câu hỏi gợi ý viết nhật ký trong 10 phút\n"
            "- Hôm nay khoảnh khắc nào khiến năng lượng của mình tụt xuống rõ nhất?\n"
            "- Điều gì đang nằm trong tầm kiểm soát của mình và điều gì nằm ngoài tầm kiểm soát?\n"
            "- Một việc nhỏ hôm nay mình đã cố gắng làm tốt hoặc thấy biết ơn là gì?\n\n"
            "3. Nguyên tắc vàng\n"
            "Viết cho chính mình đọc — không cần trau chuốt câu chữ, không tự phán xét cảm xúc là đúng hay sai."
        ),
    },
    {
        "slug": "vn-11-vuot-qua-noi-dau-chia-tay-va-mat-mat-tinh-cam-vn",
        "title": "Chữa lành sau chia tay: Hiểu tiến trình tiếc thương để không tự trách bản thân",
        "origin": "vietnam",
        "source_name": "VnExpress Sức khỏe – Chuyên mục Tâm lý",
        "source_url": "https://vnexpress.net/suc-khoe",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 6,
        "summary": "Giải thích phản ứng đau đớn thật sự của não bộ khi đứt gãy gắn bó tình cảm và các bước phục hồi vững vàng, tôn trọng nhịp cảm xúc cá nhân.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Tâm lý tình cảm – VnExpress Sức khỏe.\n\n"
            "1. Đau buồn sau chia tay là phản ứng gắn bó bình thường\n"
            "Kết thúc một mối quan hệ sâu sắc tạo ra khoảng trống về thói quen, kỳ vọng và điểm tựa cảm xúc. "
            "Cảm giác hụt hẫng, nhớ nhung xen lẫn tức giận không có nghĩa bạn yếu đuối — đó là tiến trình não bộ đang điều chỉnh lại.\n\n"
            "2. Những bước chăm sóc bản thân giai đoạn đầu\n"
            "- Cho phép bản thân buồn trong một khung thời gian rõ ràng thay vì kìm nén.\n"
            "- Tạm giới hạn việc theo dõi trang cá nhân của người cũ để vết thương có không gian khép miệng.\n"
            "- Tránh khái quát hóa kiểu 'mình không xứng đáng được yêu'; một mối quan hệ khép lại phản ánh sự chưa phù hợp, "
            "không định nghĩa giá trị con người bạn.\n"
            "- Kết nối lại với bạn bè tin cậy, duy trì ăn ngủ điều độ và những thói quen nhỏ mang lại sự vững chãi."
        ),
    },
    {
        "slug": "vn-12-quan-ly-lo-au-tai-chinh-o-nguoi-tre-vn",
        "title": "Lo âu tài chính và áp lực cơm áo: Biến nỗi sợ mơ hồ thành kế hoạch cụ thể từng bước",
        "origin": "vietnam",
        "source_name": "Báo Thanh Niên – Đời sống & Tâm lý",
        "source_url": "https://thanhnien.vn",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 5,
        "summary": "Cách tách bạch giá trị bản thân khỏi số dư tài khoản và giảm cảm giác choáng ngợp tài chính bằng những hành động nhỏ có thể kiểm soát.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Sức khỏe & Đời sống – Báo Thanh Niên.\n\n"
            "1. Vì sao lo âu tiền bạc thường nặng nề hơn vào ban đêm?\n"
            "Chi phí sinh hoạt, nợ học phí hoặc áp lực phụ giúp gia đình thường trở thành nỗi lo dai dẳng nhất khi ta nằm yên "
            "trong bóng tối và không thể hành động ngay.\n\n"
            "2. Bốn bước hạ nhiệt lo âu tài chính\n"
            "- Nhìn thẳng vào con số thay vì né tránh: ghi rõ thu nhập, chi phí cố định và khoản cần ưu tiên trong 30 ngày tới.\n"
            "- Tách 'giải quyết vấn đề' khỏi 'giờ nghỉ ngơi': chỉ xem bảng chi tiêu vào một khung giờ ban ngày cố định.\n"
            "- Xây quỹ dự phòng nhỏ dù chỉ 5–10% thu nhập để tạo cảm giác an toàn tâm lý.\n"
            "- Tách giá trị bản thân khỏi thu nhập hiện tại: bạn đang ở một chặng đường tài chính, không phải bản án cố định."
        ),
    },
    {
        "slug": "vn-13-dau-hieu-khi-nen-di-gap-chuyen-gia-tam-ly-bach-mai",
        "title": "Khi nào nên gặp chuyên gia tâm lý? Xóa bỏ định kiến để chăm sóc tinh thần chủ động",
        "origin": "vietnam",
        "source_name": "Viện Sức khỏe Tâm thần – BV Bạch Mai",
        "source_url": "https://nimh.gov.vn",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 5,
        "summary": "Phân biệt vai trò giữa trò chuyện với bạn bè, tham vấn tâm lý chuyên nghiệp và thăm khám y khoa; các dấu hiệu gợi ý nên kết nối chuyên gia sớm.",
        "body": (
            "Nguồn tham khảo: Viện Sức khỏe Tâm thần – Bệnh viện Bạch Mai.\n\n"
            "1. Gặp chuyên gia tâm lý không có nghĩa là 'có bệnh nặng'\n"
            "Cũng như khám sức khỏe định kỳ cho cơ thể, tham vấn tâm lý là không gian trung lập, bảo mật nơi bạn được lắng nghe "
            "bởi người có chuyên môn giúp nhìn rõ khuôn mẫu cảm xúc và xây dựng kỹ năng ứng phó lành mạnh.\n\n"
            "2. 5 dấu hiệu nên cân nhắc đặt lịch tham vấn\n"
            "- Khí sắc trầm buồn, lo âu hoặc mất hứng thú kéo dài trên 2 tuần.\n"
            "- Rối loạn giấc ngủ hoặc ăn uống rõ rệt kéo dài.\n"
            "- Công việc, học tập hoặc các mối quan hệ quan trọng bị ảnh hưởng rõ.\n"
            "- Bạn lặp đi lặp lại cùng một vòng xoáy xung đột hoặc tự trách mà khó tự gỡ.\n"
            "- Xuất hiện cảm giác bế tắc nặng — lúc này hãy ưu tiên tìm hỗ trợ chuyên môn hoặc gọi cấp cứu 115 ngay."
        ),
    },
    {
        "slug": "vn-14-van-dong-the-chat-va-suc-khoe-nao-bo-bo-y-te",
        "title": "Đi bộ 20 phút mỗi ngày: 'Liều thuốc tự nhiên' cải thiện tâm trạng và giảm căng thẳng",
        "origin": "vietnam",
        "source_name": "Bộ Y tế Việt Nam – Chương trình Sức khỏe Việt Nam",
        "source_url": "https://moh.gov.vn",
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 4,
        "summary": "Tác động tích cực của vận động nhịp nhàng cường độ vừa lên serotonin, endorphin và chất lượng giấc ngủ cho người làm việc văn phòng.",
        "body": (
            "Nguồn tham khảo: Bộ Y tế Việt Nam – Tài liệu vận động nâng cao sức khỏe tinh thần.\n\n"
            "1. Kết nối mật thiết giữa cơ thể và tâm trí\n"
            "Ngồi liên tục trước màn hình 8–10 giờ khiến cơ thể ứ trệ và căng thẳng tích tụ trong hệ cơ. Chỉ cần 15–30 phút "
            "đi bộ nhanh, đạp xe nhẹ hoặc giãn cơ nhịp nhàng đã giúp tăng lưu lượng máu lên não và kích thích tiết endorphin.\n\n"
            "2. Bắt đầu từ ngưỡng nhỏ nhất khi đang mệt\n"
            "- Khi năng lượng thấp, không cần ép chạy 5km: chỉ cần 10 phút đi bộ ngoài trời hít thở không khí tự nhiên.\n"
            "- Kết hợp chú tâm vào nhịp bước chân và khung cảnh xung quanh để tâm trí thoát khỏi luồng suy nghĩ công việc.\n"
            "- Duy trì đều đặn 4–5 buổi/tuần mang lại lợi ích bền vững hơn tập quá sức rồi bỏ dở."
        ),
    },
    {
        "slug": "vn-15-xay-dung-ranh-gioi-lanh-manh-trong-cong-viec-vn",
        "title": "Nghệ thuật nói 'Không' mà không áy náy: Thiết lập ranh giới lành mạnh để tránh quá tải",
        "origin": "vietnam",
        "source_name": "VnExpress Đời sống – Kỹ năng Tâm lý",
        "source_url": "https://vnexpress.net/doi-song",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 5,
        "summary": "Hiểu tâm lý thích làm hài lòng mọi người (people-pleasing) và 3 mẫu câu từ chối lịch sự, rõ ràng trong công việc lẫn quan hệ cá nhân.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Kỹ năng sống & Tâm lý – VnExpress.\n\n"
            "1. Ranh giới không phải là ích kỷ\n"
            "Nhiều người nhận thêm mọi yêu cầu vì sợ bị đánh giá là khó tính hoặc sợ mất lòng. Lâu dần, sự ôm đồm dẫn đến "
            "kiệt sức âm ỉ và ấm ức ngầm trong mối quan hệ.\n\n"
            "2. Ba mẫu câu từ chối tôn trọng cả hai phía\n"
            "- Đưa ra lựa chọn ưu tiên: 'Tuần này mình đang tập trung hoàn tất hạng mục A, mình có thể hỗ trợ phần này vào chiều thứ Tư được không?'\n"
            "- Rõ ràng và ngắn gọn: 'Cảm ơn bạn đã tin tưởng, nhưng giai đoạn này lịch của mình đã kín nên chưa thể nhận thêm.'\n"
            "- Xin thời gian cân nhắc: 'Để mình xem lại lịch rồi phản hồi bạn trước 17h hôm nay nhé.'\n\n"
            "3. Chấp nhận cảm giác hơi ngượng lúc đầu\n"
            "Cảm giác hơi ngại khi mới tập đặt ranh giới là rất bình thường và sẽ giảm dần khi bạn thấy sức khỏe tinh thần được bảo vệ."
        ),
    },
    {
        "slug": "vn-16-cam-giac-co-don-giua-thanh-pho-dong-duc-vn",
        "title": "Cô đơn giữa đô thị đông đúc: Cách nuôi dưỡng kết nối chân thật thay vì giao tiếp hời hợt",
        "origin": "vietnam",
        "source_name": "Báo Tuổi Trẻ – Sức khỏe Tinh thần",
        "source_url": "https://tuoitre.vn",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 5,
        "summary": "Phân biệt ở một mình bình yên với cảm giác cô đơn kéo dài, và các bước nhỏ để xây dựng kết nối an toàn với cộng đồng xung quanh.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Sức khỏe Tinh thần – Báo Tuổi Trẻ.\n\n"
            "1. Ở một mình khác với cô đơn\n"
            "Ta có thể ở giữa hàng trăm người nhưng vẫn thấy cô đơn nếu không có ai để chia sẻ thật lòng. Ngược lại, khoảng thời "
            "gian ở một mình chủ động giúp nạp lại năng lượng.\n\n"
            "2. Các bước nhỏ phá vỡ vòng lặp thu mình\n"
            "- Gửi một tin nhắn hỏi thăm chân thành tới một người bạn cũ mà không cần chờ dịp đặc biệt.\n"
            "- Tham gia một cộng đồng lành mạnh theo sở thích cố định hằng tuần (chạy bộ, đọc sách, thiện nguyện, chia sẻ tích cực).\n"
            "- Thực hành lắng nghe chủ động trong các cuộc trò chuyện ngắn hằng ngày: cảm giác được kết nối đến từ chất lượng "
            "chứ không phải số lượng mối quan hệ."
        ),
    },
    {
        "slug": "vn-17-cham-soc-tinh-than-mua-thi-cho-sinh-vien-vn",
        "title": "Giữ vững tâm lý mùa thi cử: Vượt qua nỗi sợ trượt và áp lực hoàn hảo",
        "origin": "vietnam",
        "source_name": "Báo Sức khỏe & Đời sống – Bộ Y tế",
        "source_url": "https://suckhoedoisong.vn",
        "category": "Học đường & Gia đình",
        "reading_minutes": 5,
        "summary": "Chiến lược ôn tập bảo vệ trí nhớ dài hạn, giảm thức trắng đêm và cách xử lý cảm giác 'trắng xóa đầu óc' trước kỳ thi quan trọng.",
        "body": (
            "Nguồn tham khảo: Báo Sức khỏe & Đời sống – Chuyên mục Sức khỏe Học đường.\n\n"
            "1. Cạm bẫy thức trắng đêm học nhồi\n"
            "Giấc ngủ REM và giấc ngủ sâu là giai đoạn não bộ củng cố trí nhớ dài hạn. Thức thâu đêm khiến khả năng truy xuất "
            "kiến thức và kiểm soát cảm xúc giảm mạnh ngay sáng hôm sau.\n\n"
            "2. Lịch ôn tập khoa học bảo vệ tinh thần\n"
            "- Dùng chu kỳ học 45 phút – nghỉ 10 phút rời khỏi bàn học.\n"
            "- Ưu tiên ngủ đủ 7 giờ trước ngày thi thay vì cố nhồi thêm 1 chương vào lúc 2 giờ sáng.\n"
            "- Khi thấy hồi hộp trong phòng thi: đặt bút xuống 30 giây, thả lỏng hai vai và hít thở chậm 4 nhịp.\n"
            "- Nhắc bản thân rằng một kỳ thi chỉ là một cột mốc đánh giá tại thời điểm đó, không quyết định toàn bộ tương lai."
        ),
    },
    {
        "slug": "vn-18-hieu-ve-cam-xuc-gian-du-va-ha-nhiet-an-toan-vn",
        "title": "Hiểu cơn giận dữ: Cách hạ nhiệt trong 90 giây để không nói lời làm tổn thương",
        "origin": "vietnam",
        "source_name": "Bệnh viện Tâm thần TP.HCM",
        "source_url": "https://bvtt-tphcm.org.vn",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Nhận diện lớp cảm xúc bên dưới sự tức giận (tổn thương, bất lực, sợ bị xem nhẹ) và quy tắc tạm dừng 90 giây giúp phản hồi tỉnh táo hơn.",
        "body": (
            "Nguồn tham khảo: Tài liệu giáo dục tâm lý – Bệnh viện Tâm thần TP.HCM.\n\n"
            "1. Cơn giận thường là 'tấm khiên' của một nỗi đau khác\n"
            "Đằng sau sự cáu gắt thường ẩn chứa cảm giác mệt mỏi, bị coi thường, lo sợ hoặc bất lực. Nhận diện đúng cảm xúc gốc "
            "giúp ta giải quyết đúng vấn đề thay vì trút giận lên người thân.\n\n"
            "2. Quy tắc tạm dừng 90 giây\n"
            "- Nhận biết tín hiệu cơ thể: hàm nghiến chặt, mặt nóng bừng, giọng nói to dần.\n"
            "- Nói rõ nhu cầu tạm dừng: 'Mình đang hơi nóng giận, cho mình 15 phút ra ngoài uống nước rồi mình nói chuyện tiếp nhé.'\n"
            "- Rửa mặt bằng nước mát hoặc đi bộ vài phút để nhịp tim trở về mức ổn định trước khi phản hồi."
        ),
    },
    {
        "slug": "vn-19-thien-chanh-niem-trong-doi-song-hien-dai-vn",
        "title": "Thực hành chánh niệm 5 phút mỗi ngày cho người bận rộn: Không cần ngồi xếp bằng hàng giờ",
        "origin": "vietnam",
        "source_name": "Hệ thống Y tế Vinmec",
        "source_url": "https://www.vinmec.com",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 4,
        "summary": "Đưa chánh niệm vào các sinh hoạt thường nhật như uống trà, đi bộ, rửa tay để cắt ngang dòng suy nghĩ lo âu về quá khứ và tương lai.",
        "body": (
            "Nguồn tham khảo: Hệ thống Y tế Vinmec – Chăm sóc sức khỏe tinh thần chủ động.\n\n"
            "1. Chánh niệm không phải là 'làm trống rỗng đầu óc'\n"
            "Chánh niệm đơn giản là chú ý có chủ đích vào khoảnh khắc hiện tại mà không phán xét. Khi tâm trí lang thang sang "
            "nỗi lo công việc, bạn chỉ cần nhận ra điều đó và nhẹ nhàng đưa sự chú ý quay lại hơi thở.\n\n"
            "2. Ba cách thực hành 3–5 phút ngay trong ngày\n"
            "- Uống một ly nước hoặc tách trà sáng trong im lặng, cảm nhận nhiệt độ và hương vị.\n"
            "- Quét cơ thể nhanh (Body Scan) 3 phút buổi trưa: thả lỏng trán, hàm, vai và bàn tay.\n"
            "- Lắng nghe trọn vẹn 1 bản nhạc dịu mà không làm việc khác cùng lúc."
        ),
    },
    {
        "slug": "vn-20-dinh-duong-va-truc-nao-ruot-anh-huong-tam-trang-tam-anh",
        "title": "Trục não – ruột và dinh dưỡng tinh thần: Ăn uống điều độ giúp ổn định cảm xúc ra sao?",
        "origin": "vietnam",
        "source_name": "Bệnh viện Đa khoa Tâm Anh",
        "source_url": "https://tamanhhospital.vn",
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 5,
        "summary": "Vai trò của đường huyết ổn định, omega-3, thực phẩm giàu chất xơ và việc tránh bỏ bữa đối với mức năng lượng và độ bền cảm xúc hằng ngày.",
        "body": (
            "Nguồn tham khảo: Chuyên khoa Dinh dưỡng & Thần kinh – Bệnh viện Đa khoa Tâm Anh.\n\n"
            "1. Đường huyết tụt và caffeine quá mức làm tăng cảm giác bồn chồn\n"
            "Bỏ bữa sáng hoặc nạp quá nhiều trà sữa, cà phê đậm đặc khi bụng rỗng khiến đường huyết dao động mạnh, gây run tay, "
            "hồi hộp và dễ cáu kỉnh — dễ bị nhầm với lo âu tâm lý.\n\n"
            "2. Nguyên tắc ăn uống hỗ trợ tinh thần ổn định\n"
            "- Ăn đủ bữa đúng giờ với tinh bột hấp thu chậm, đạm lành mạnh và rau xanh.\n"
            "- Bổ sung thực phẩm giàu omega-3 (cá béo, hạt óc chó, hạt chia) và lợi khuẩn tự nhiên (sữa chua).\n"
            "- Uống đủ nước lọc xuyên suốt ngày làm việc; mất nước nhẹ cũng làm giảm khả năng tập trung và tăng mệt mỏi."
        ),
    },
    {
        "slug": "vn-21-vuot-qua-su-tri-hoan-do-lo-au-perfectionism-vn",
        "title": "Trì hoãn không phải do lười biếng: Gỡ rối nỗi sợ làm không hoàn hảo",
        "origin": "vietnam",
        "source_name": "VnExpress Sức khỏe – Tâm lý Hành vi",
        "source_url": "https://vnexpress.net/suc-khoe",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 5,
        "summary": "Lý giải trì hoãn như một cơ chế né tránh cảm xúc khó chịu (sợ thất bại, sợ bị chê) và quy tắc 5 phút để phá vỡ sức ỳ.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Tâm lý Hành vi – VnExpress Sức khỏe.\n\n"
            "1. Gốc rễ cảm xúc của sự trì hoãn\n"
            "Nhiều người trì hoãn dù rất quan tâm đến kết quả. Khi một nhiệm vụ có vẻ quá lớn hoặc đi kèm nỗi sợ làm chưa đủ tốt, "
            "não bộ tìm cách trốn sang việc dễ hơn (lướt điện thoại, dọn bàn) để tạm giảm căng thẳng tức thì.\n\n"
            "2. Chiến lược khởi động nhẹ nhàng\n"
            "- Quy tắc 5 phút: chỉ cam kết mở tài liệu và viết bản nháp xấu trong đúng 5 phút.\n"
            "- Chia nhiệm vụ thành bước nhỏ đến mức không gây ngán (ví dụ: 'viết 3 gạch đầu dòng mở bài' thay vì 'viết xong báo cáo').\n"
            "- Tha thứ cho bản thân sau mỗi lần trì hoãn: tự trách nặng nề chỉ làm tăng áp lực và kéo dài vòng lặp trì hoãn."
        ),
    },
    {
        "slug": "vn-22-cham-soc-suc-khoe-tinh-than-nguoi-cao-tuoi-hcdc",
        "title": "Đồng hành cùng sức khỏe tinh thần người lớn tuổi trong gia đình Việt",
        "origin": "vietnam",
        "source_name": "Trung tâm Kiểm soát Bệnh tật TP.HCM (HCDC)",
        "source_url": "https://hcdc.vn",
        "category": "Học đường & Gia đình",
        "reading_minutes": 5,
        "summary": "Nhận diện sớm cảm giác hụt hẫng sau nghỉ hưu, nỗi cô đơn tuổi xế chiều và những thói quen nhỏ giúp ông bà, cha mẹ sống vui khỏe hơn.",
        "body": (
            "Nguồn tham khảo: Trung tâm Kiểm soát Bệnh tật TP.HCM (HCDC).\n\n"
            "1. Những thay đổi lớn ở giai đoạn nghỉ hưu\n"
            "Khi giảm vai trò công việc, sức khỏe thể chất thay đổi và con cháu bận rộn, người lớn tuổi dễ rơi vào cảm giác "
            "trống trải, khó ngủ hoặc ít muốn trò chuyện. Đôi khi nỗi buồn ở người cao tuổi lại biểu hiện qua than phiền đau nhức cơ thể.\n\n"
            "2. Cách con cháu chăm sóc thiết thực\n"
            "- Duy trì những cuộc gọi hoặc bữa cơm hỏi thăm đều đặn và thực sự lắng nghe câu chuyện của ông bà, cha mẹ.\n"
            "- Khuyến khích tham gia câu lạc bộ dưỡng sinh, đi bộ công viên, làm vườn hoặc sinh hoạt khu phố.\n"
            "- Đưa đi khám sức khỏe định kỳ kết hợp theo dõi giấc ngủ và khí sắc nếu có dấu hiệu suy giảm kéo dài."
        ),
    },
    {
        "slug": "vn-23-hoi-chung-ke-mao-danh-imposter-syndrome-o-nguoi-di-lam-vn",
        "title": "Hội chứng kẻ mạo danh (Imposter Syndrome): Khi thành công vẫn đi kèm nỗi sợ 'mình không đủ giỏi'",
        "origin": "vietnam",
        "source_name": "Báo Tuổi Trẻ – Kỹ năng Nghề nghiệp",
        "source_url": "https://tuoitre.vn",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Cách nhận diện tâm lý tự hạ thấp thành tựu cá nhân ở sinh viên mới ra trường và người đi làm, kèm bài tập lưu giữ bằng chứng năng lực thực tế.",
        "body": (
            "Nguồn tham khảo: Chuyên mục Tâm lý Nghề nghiệp – Báo Tuổi Trẻ.\n\n"
            "1. Biểu hiện thường thấy\n"
            "Bạn hoàn thành tốt dự án nhưng vẫn nghĩ 'chỉ là ăn may thôi', luôn sợ một ngày đồng nghiệp phát hiện mình không "
            "giỏi như kỳ vọng. Nỗi sợ này khiến nhiều người làm việc quá sức để che giấu cảm giác bất an.\n\n"
            "2. Ba cách củng cố sự tự tin thực tế\n"
            "- Lưu lại 'thư mục ghi nhận': tập hợp lời khen, kết quả công việc và những khó khăn bạn từng vượt qua.\n"
            "- Chuyển từ 'mình phải biết hết mọi thứ' sang 'mình đang trong quá trình học hỏi và cải thiện'.\n"
            "- Chia sẻ cảm giác này với một người cố vấn (mentor) hoặc đồng nghiệp tin cậy — bạn sẽ bất ngờ khi thấy rất nhiều "
            "người giàu kinh nghiệm cũng từng trải qua cảm giác tương tự."
        ),
    },
    {
        "slug": "vn-24-phong-ngua-bat-nat-mang-cyberbullying-unicef-vn",
        "title": "Bảo vệ tinh thần trước bình luận tiêu cực và bắt nạt trên không gian mạng",
        "origin": "vietnam",
        "source_name": "UNICEF Việt Nam",
        "source_url": "https://www.unicef.org/vietnam/vi",
        "category": "Học đường & Gia đình",
        "reading_minutes": 5,
        "summary": "Hướng dẫn thực tế giúp bảo vệ quyền riêng tư, không cuốn vào tranh cãi độc hại trên mạng và tìm điểm tựa an toàn khi bị công kích trực tuyến.",
        "body": (
            "Nguồn tham khảo: UNICEF Việt Nam – Cẩm nang an toàn tinh thần trên môi trường số.\n\n"
            "1. Tác động tinh thần của bắt nạt mạng\n"
            "Khác với xung đột trực tiếp, bình luận ác ý trên mạng có thể xuất hiện 24/7 ngay trong phòng ngủ của bạn, gây lo âu, "
            "mất ngủ và cảm giác bị cô lập.\n\n"
            "2. Quy trình bảo vệ bản thân 4 bước\n"
            "- Không phản hồi trong lúc tức giận: tranh cãi qua lại thường chỉ tiếp thêm năng lượng cho hành vi quấy rối.\n"
            "- Lưu bằng chứng (ảnh chụp màn hình), chặn tài khoản và sử dụng công cụ báo cáo vi phạm của nền tảng.\n"
            "- Tạm rời mạng xã hội 24–48 giờ để hệ thần kinh dịu xuống.\n"
            "- Chia sẻ với người thân, nhà trường hoặc chuyên gia tâm lý — bạn không cần phải đối mặt một mình."
        ),
    },
    {
        "slug": "vn-25-tho-co-hoanh-va-thu-gian-co-bap-vinmec",
        "title": "Thư giãn cơ bắp tăng tiến (PMR) kết hợp thở cơ hoành giúp ngủ sâu và dịu căng thẳng",
        "origin": "vietnam",
        "source_name": "Hệ thống Y tế Vinmec",
        "source_url": "https://www.vinmec.com",
        "category": "Giấc ngủ",
        "reading_minutes": 5,
        "summary": "Bài tập thư giãn khoa học kéo dài 7 phút giúp giải phóng vùng cơ cổ, vai, gáy bị siết cứng sau một ngày làm việc áp lực.",
        "body": (
            "Nguồn tham khảo: Hệ thống Y tế Vinmec – Phục hồi chức năng & Quản lý căng thẳng.\n\n"
            "1. Nguyên lý hoạt động\n"
            "Căng thẳng tinh thần luôn đi kèm co cứng cơ bắp âm thầm. Khi bạn chủ động siết nhẹ từng nhóm cơ trong 5 giây rồi "
            "thả lỏng hoàn toàn trong 10 giây, cơ thể cảm nhận rõ sự đối lập giữa 'căng' và 'mềm', từ đó gửi tín hiệu thư giãn sâu lên não.\n\n"
            "2. Hướng dẫn thực hành 7 phút trước khi ngủ\n"
            "- Nằm hoặc ngồi tựa lưng thoải mái, đặt một tay lên bụng.\n"
            "- Hít sâu bằng mũi 4 giây để bụng phồng lên, thở ra chậm 6 giây qua miệng.\n"
            "- Lần lượt siết nhẹ 5 giây rồi thả lỏng 10 giây theo thứ tự: bàn chân -> bắp chân -> đùi -> bàn tay -> vai -> cơ mặt.\n"
            "- Kết thúc bằng 3 hơi thở chậm và cảm nhận sức nặng êm dịu của cơ thể trên nệm."
        ),
    },
    # =========================================================================
    # PHẦN II — 25 BÀI BÁO & TÀI LIỆU QUỐC TẾ NỔI TIẾNG (origin = "international")
    # =========================================================================
    {
        "slug": "intl-01-who-lam-dieu-quan-trong-khi-cang-thang",
        "title": "Làm điều quan trọng trong thời điểm căng thẳng: 5 kỹ năng nền tảng theo cẩm nang WHO",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO)",
        "source_url": "https://www.who.int/publications/i/item/9789240003927",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 6,
        "summary": "Tóm lược cẩm nang nổi tiếng 'Doing What Matters in Times of Stress' của WHO gồm 5 kỹ năng thực hành: Tiếp đất, Gỡ móc suy nghĩ, Hành động theo giá trị, Tử tế và Tạo không gian.",
        "body": (
            "Lược dịch & biên soạn từ cẩm nang 'Doing What Matters in Times of Stress' – Tổ chức Y tế Thế giới (WHO).\n\n"
            "1. Tiếp đất (Grounding) khi bão cảm xúc kéo đến\n"
            "Cảm xúc mạnh giống như một cơn bão: ta không thể dừng cơn bão ngay lập tức, nhưng có thể thả neo bằng cách chú tâm "
            "vào hơi thở, bàn chân chạm sàn và các giác quan hiện tại.\n\n"
            "2. Gỡ móc khỏi suy nghĩ khó chịu (Unhooking)\n"
            "Thay vì bị cuốn vào câu 'Mình thật vô dụng', hãy lùi một bước và đặt tên: 'Mình đang nhận thấy một suy nghĩ tự phán xét "
            "xuất hiện'. Việc gọi tên giúp tách bạn ra khỏi suy nghĩ đó.\n\n"
            "3. Hành động theo giá trị cốt lõi (Acting on Your Values)\n"
            "Dù hoàn cảnh khó khăn, bạn vẫn có thể chọn một hành động nhỏ mỗi ngày phản ánh con người bạn muốn trở thành "
            "(quan tâm, kiên nhẫn, trung thực, chăm sóc sức khỏe).\n\n"
            "4. Đối xử tử tế với chính mình (Being Kind) & Tạo không gian (Making Room)\n"
            "Thay vì chiến đấu xua đuổi cảm giác buồn bã, hãy cho nó một khoảng thở nhẹ nhàng và tự nói với mình những lời "
            "ấm áp như cách bạn an ủi một người bạn thân."
        ),
    },
    {
        "slug": "intl-02-stanford-tieng-tho-dai-sinh-ly-physiological-sigh",
        "title": "Kỹ thuật 'Tiếng thở dài sinh lý' (Physiological Sigh) từ Đại học Stanford giúp hạ nhịp tim tức thì",
        "origin": "international",
        "source_name": "Stanford Medicine – Phòng thí nghiệm Thần kinh học Huberman",
        "source_url": "https://med.stanford.edu",
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 4,
        "summary": "Nghiên cứu lâm sàng từ Stanford cho thấy chỉ 2–3 chu kỳ hít đúp qua mũi và thở ra thật dài qua miệng giúp giải phóng CO2 và làm dịu căng thẳng nhanh hơn nhiều kiểu thở khác.",
        "body": (
            "Biên soạn từ nghiên cứu về điều hòa hô hấp đăng trên Cell Reports Medicine – Đại học Y Stanford.\n\n"
            "1. Cơ chế sinh học đằng sau tiếng thở dài tự nhiên\n"
            "Trong phổi có hàng triệu phế nang nhỏ li ti dễ bị xẹp nhẹ khi ta căng thẳng và thở nông. Một nhịp hít đúp (hít sâu lần 1 "
            "rồi nhấp thêm một hơi ngắn lần 2) giúp mở bung các phế nang, sau đó hơi thở ra kéo dài sẽ đẩy CO2 thừa ra ngoài và "
            "kích hoạt nhanh nhánh phó giao cảm làm chậm nhịp tim.\n\n"
            "2. Cách thực hiện trong 60 giây\n"
            "- Bước 1: Hít vào sâu bằng mũi khoảng 80% dung tích phổi.\n"
            "- Bước 2: Ngay lập tức hít thêm một hơi ngắn thứ hai bằng mũi để làm đầy hoàn toàn phổi.\n"
            "- Bước 3: Thở ra thật chậm, dài và êm bằng miệng cho đến khi hết hơi.\n"
            "- Lặp lại 3–5 chu kỳ bất cứ khi nào bạn thấy tim đập nhanh, căng thẳng trước cuộc họp hoặc khó ngủ."
        ),
    },
    {
        "slug": "intl-03-harvard-health-hieu-ve-phan-ung-stress",
        "title": "Hiểu phản ứng căng thẳng và cách kích hoạt 'Phản ứng thư giãn' theo Harvard Health",
        "origin": "international",
        "source_name": "Harvard Health Publishing – Đại học Y Harvard",
        "source_url": "https://www.health.harvard.edu",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 6,
        "summary": "Giải thích trục HPA gây căng thẳng mạn tính và 4 phương pháp khoa học từ Harvard giúp cơ thể chuyển từ chế độ cảnh báo sang phục hồi sâu.",
        "body": (
            "Biên soạn từ tài liệu 'Understanding the Stress Response' – Trường Y Harvard (Harvard Health Publishing).\n\n"
            "1. Khi chuông báo động sinh học không chịu tắt\n"
            "Hệ thống báo động của cơ thể được thiết kế để sinh tồn trước nguy hiểm ngắn hạn. Nhưng với áp lực công việc, tin nhắn "
            "liên tục và lo âu kéo dài, chuông báo động reo suốt ngày khiến nhịp tim, huyết áp và đường huyết luôn bị đẩy cao.\n\n"
            "2. Kích hoạt 'Phản ứng thư giãn' (Relaxation Response)\n"
            "Bác sĩ Herbert Benson (Đại học Harvard) chứng minh ta có thể chủ động bật cơ chế đối trọng bằng:\n"
            "- Hít thở sâu có nhịp đều đặn 5–10 phút mỗi ngày.\n"
            "- Vận động nhịp nhàng như đi bộ, yoga, thái cực quyền.\n"
            "- Kết nối xã hội ấm áp: sự hiện diện của người thân tin cậy làm giảm đáng kể nồng độ cortisol.\n"
            "- Thiết kế khoảng nghỉ ngắn giữa ngày thay vì chờ đến cuối tuần mới nghỉ."
        ),
    },
    {
        "slug": "intl-04-apa-nhung-bay-suy-nghi-nhan-thuc-cbt",
        "title": "Nhận diện 6 'bẫy suy nghĩ' phổ biến khiến nỗi lo phình to theo tâm lý học nhận thức (APA)",
        "origin": "international",
        "source_name": "Hiệp hội Tâm lý học Hoa Kỳ (APA)",
        "source_url": "https://www.apa.org",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 6,
        "summary": "Giới thiệu các sai lệch nhận thức kinh điển trong CBT như suy nghĩ trắng-đen, thảm họa hóa và đọc suy nghĩ người khác, kèm câu hỏi tự kiểm chứng lành mạnh.",
        "body": (
            "Biên soạn từ tài liệu giáo dục tâm lý nhận thức hành vi (CBT) – Hiệp hội Tâm lý học Hoa Kỳ (APA).\n\n"
            "1. Không phải suy nghĩ nào xuất hiện trong đầu cũng là sự thật\n"
            "Khi mệt mỏi hoặc lo âu, não bộ hay chạy những 'lối tắt' bi quan gọi là bẫy suy nghĩ:\n"
            "- Tư duy trắng – đen: 'Không đạt điểm tuyệt đối nghĩa là thất bại hoàn toàn.'\n"
            "- Thảm họa hóa: 'Một lỗi nhỏ hôm nay chắc chắn sẽ khiến mình mất việc.'\n"
            "- Đọc suy nghĩ người khác: 'Bạn ấy trả lời tin nhắn ngắn chắc chắn là đang giận mình.'\n"
            "- Lọc bỏ điều tích cực: chỉ nhớ 1 lời góp ý mà quên 9 điều đã làm tốt.\n\n"
            "2. Ba câu hỏi kiểm chứng nhẹ nhàng\n"
            "- Bằng chứng thực tế ủng hộ và phản bác suy nghĩ này là gì?\n"
            "- Nếu một người bạn thân gặp đúng tình huống này, mình sẽ nói gì với họ?\n"
            "- Một góc nhìn cân bằng và thực tế hơn ngay lúc này là gì?"
        ),
    },
    {
        "slug": "intl-05-kristin-neff-tu-thuong-self-compassion",
        "title": "Tự thương (Self-Compassion): 3 trụ cột của TS. Kristin Neff giúp thôi tự chỉ trích bản thân",
        "origin": "international",
        "source_name": "TS. Kristin Neff – Đại học Texas (Self-Compassion Research)",
        "source_url": "https://self-compassion.org",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Khác với sự buông thả, tự thương giúp con người đứng dậy bền bỉ hơn sau vấp ngã dựa trên 3 yếu tố: Tử tế với mình, Tính nhân loại chung và Chánh niệm.",
        "body": (
            "Biên soạn từ công trình nghiên cứu của TS. Kristin Neff về Tự thương (Self-Compassion).\n\n"
            "1. Vì sao tự mắng nhiếc bản thân không giúp bạn tiến bộ hơn?\n"
            "Nhiều người tin rằng phải khắc nghiệt với chính mình mới có động lực. Nghiên cứu cho thấy tự chỉ trích nặng nề thực chất "
            "kích hoạt nỗi sợ thất bại, dẫn đến trì hoãn và kiệt sức.\n\n"
            "2. Ba trụ cột của Tự thương\n"
            "- Tử tế với chính mình (Self-kindness): nói chuyện với mình bằng giọng điệu ấm áp thay vì cay nghiệt khi mắc lỗi.\n"
            "- Tính nhân loại chung (Common humanity): nhắc bản thân rằng sai sót, mệt mỏi và tổn thương là trải nghiệm chung của mọi "
            "con người — bạn không phải ngoại lệ đáng xấu hổ.\n"
            "- Chánh niệm (Mindfulness): nhìn nhận nỗi đau đúng như nó đang có, không phóng đại mà cũng không chối bỏ.\n\n"
            "3. Bài tập 1 phút: đặt tay lên ngực, hít chậm và thầm nhủ 'Lúc này thật không dễ dàng; bất kỳ ai ở hoàn cảnh này cũng "
            "có thể thấy mệt; mong mình đủ dịu dàng với bản thân hôm nay'."
        ),
    },
    {
        "slug": "intl-06-sleep-foundation-cbti-khong-dung-thuoc",
        "title": "Nguyên lý CBT-I giúp cải thiện mất ngủ mạn tính bền vững theo Sleep Foundation",
        "origin": "international",
        "source_name": "Sleep Foundation (Hoa Kỳ)",
        "source_url": "https://www.sleepfoundation.org",
        "category": "Giấc ngủ",
        "reading_minutes": 6,
        "summary": "Tìm hiểu phương pháp điều chỉnh nhận thức và hành vi cho giấc ngủ (CBT-I) — tiêu chuẩn vàng đầu tay trên thế giới giúp não bộ gắn chiếc giường trở lại với sự nghỉ ngơi.",
        "body": (
            "Biên soạn từ tài liệu về Liệu pháp Nhận thức Hành vi cho Mất ngủ (CBT-I) – Sleep Foundation.\n\n"
            "1. Kiểm soát kích thích (Stimulus Control)\n"
            "Nếu bạn thường xuyên nằm lướt điện thoại, làm việc hoặc lo âu hàng giờ trên giường, não bộ sẽ học nhầm rằng "
            "'chiếc giường là nơi để tỉnh táo và suy nghĩ'. Hãy dành giường chỉ cho giấc ngủ và sự thư giãn nhẹ.\n\n"
            "2. Tạo 'vùng đệm hạ cánh' 45 phút trước giờ ngủ\n"
            "Não bộ không có công tắc bật/tắt tức thì. Hãy tạo chuỗi tín hiệu lặp lại mỗi tối: giảm đèn vàng ấm -> tắm nước ấm "
            "hoặc rửa mặt -> nghe âm thanh nhẹ hoặc đọc sách giấy -> đi ngủ.\n\n"
            "3. Gỡ bỏ nỗi lo về giấc ngủ\n"
            "Một đêm ngủ ít không phá hỏng cả tuần của bạn. Càng giảm áp lực 'phải ngủ ngay lập tức', giấc ngủ tự nhiên càng dễ quay lại."
        ),
    },
    {
        "slug": "intl-07-nimh-hieu-dung-ve-lo-au-va-tu-cham-soc",
        "title": "Hiểu đúng về lo âu hằng ngày và khi nào cần tìm hỗ trợ chuyên môn theo NIMH",
        "origin": "international",
        "source_name": "Viện Sức khỏe Tâm thần Quốc gia Hoa Kỳ (NIMH)",
        "source_url": "https://www.nimh.nih.gov",
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 5,
        "summary": "Tổng hợp hướng dẫn dễ hiểu từ NIMH về sự khác biệt giữa lo lắng hữu ích với lo âu dai dẳng và các chiến lược tự chăm sóc hàng ngày dựa trên bằng chứng.",
        "body": (
            "Biên soạn từ tài liệu 'Caring for Your Mental Health' – Viện Sức khỏe Tâm thần Quốc gia Hoa Kỳ (NIMH).\n\n"
            "1. Lo lắng bình thường khác gì lo âu dai dẳng?\n"
            "Lo lắng trước một buổi thuyết trình hay kỳ thi là điều tự nhiên và sẽ tan đi sau khi sự kiện kết thúc. "
            "Khi cảm giác bồn chồn, căng cơ và dự đoán điều xấu vẫn bám riết cả những ngày bình yên suốt nhiều tuần, "
            "đó là tín hiệu hệ thần kinh cần được chăm sóc bài bản.\n\n"
            "2. Các thói quen tự chăm sóc nền tảng từ NIMH\n"
            "- Duy trì vận động đều đặn ít nhất 30 phút đi bộ mỗi ngày.\n"
            "- Ngủ đúng giờ và hạn chế chất kích thích như caffeine, rượu bia.\n"
            "- Luyện tập ghi nhận điều biết ơn và tập trung vào 1–2 ưu tiên chính mỗi ngày.\n"
            "- Kết nối chuyên gia tâm lý hoặc bác sĩ khi triệu chứng ảnh hưởng giấc ngủ và sinh hoạt kéo dài."
        ),
    },
    {
        "slug": "intl-08-christina-maslach-6-nguyen-nhan-burnout",
        "title": "6 nguyên nhân gốc rễ của Kiệt sức nghề nghiệp theo nghiên cứu của GS. Christina Maslach",
        "origin": "international",
        "source_name": "GS. Christina Maslach – Đại học California, Berkeley",
        "source_url": "https://greatergood.berkeley.edu",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 6,
        "summary": "Kiệt sức không chỉ là lỗi quản lý thời gian của cá nhân mà thường đến từ sự lệch pha ở 6 khía cạnh môi trường làm việc: khối lượng, quyền tự chủ, ghi nhận, cộng đồng, công bằng và giá trị.",
        "body": (
            "Biên soạn từ công trình nghiên cứu Burnout của GS. Christina Maslach (UC Berkeley).\n\n"
            "1. Sáu yếu tố quyết định mức độ kiệt sức\n"
            "- Khối lượng công việc vượt quá khả năng phục hồi.\n"
            "- Thiếu quyền tự chủ trong cách tổ chức công việc.\n"
            "- Thiếu sự ghi nhận tương xứng với nỗ lực.\n"
            "- Thiếu sự gắn kết, hỗ trợ từ đồng nghiệp.\n"
            "- Cảm giác thiếu công bằng, minh bạch.\n"
            "- Xung đột giữa giá trị cá nhân và tính chất công việc.\n\n"
            "2. Ứng dụng để tự đánh giá tình huống của bạn\n"
            "Hãy tự hỏi trong 6 yếu tố trên, đâu là 1–2 yếu tố đang gây áp lực lớn nhất? Từ đó, bạn sẽ biết mình cần "
            "nghỉ ngơi đơn thuần, trao đổi lại phạm vi công việc hay cân nhắc điều chỉnh định hướng dài hạn."
        ),
    },
    {
        "slug": "intl-09-nhs-every-mind-matters-5-buoc-vung-tinh-than",
        "title": "5 bước tăng cường sức khỏe tinh thần mỗi ngày từ chương trình NHS Every Mind Matters (Anh)",
        "origin": "international",
        "source_name": "Hệ thống Y tế Quốc gia Anh (NHS)",
        "source_url": "https://www.nhs.uk/every-mind-matters",
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 5,
        "summary": "Mô hình '5 Steps to Mental Wellbeing' được kiểm chứng rộng rãi tại Anh: Kết nối, Vận động, Học điều mới, Cho đi và Chú tâm vào hiện tại.",
        "body": (
            "Biên soạn từ hướng dẫn '5 Steps to Mental Wellbeing' – NHS (Vương quốc Anh).\n\n"
            "1. Kết nối với người khác (Connect)\n"
            "Dành thời gian chất lượng cho gia đình, bạn bè; ưu tiên gặp gỡ trực tiếp hoặc gọi điện thay vì chỉ tương tác qua tin nhắn.\n\n"
            "2. Vận động cơ thể (Be physically active)\n"
            "Chọn hoạt động bạn thực sự thích (đi bộ, bơi, nhảy, đạp xe) để biến vận động thành niềm vui thay vì nghĩa vụ.\n\n"
            "3. Học một kỹ năng mới (Learn new skills)\n"
            "Nấu một món mới, học vài câu ngoại ngữ hoặc tự sửa một vật dụng nhỏ giúp tăng cảm giác làm chủ và tự tin.\n\n"
            "4. Trao đi điều tử tế (Give to others)\n"
            "Một lời cảm ơn chân thành, giúp đỡ đồng nghiệp hoặc tham gia hoạt động cộng đồng tạo cảm giác ý nghĩa sâu sắc.\n\n"
            "5. Chú tâm vào khoảnh khắc hiện tại (Pay attention to the present)\n"
            "Dừng lại vài phút mỗi ngày để cảm nhận hơi thở, ánh sáng và cảm xúc của chính mình."
        ),
    },
    {
        "slug": "intl-10-mayo-clinic-ho-tro-giam-suy-nghi-qua-muc-overthinking",
        "title": "Cắt vòng lặp suy nghĩ quá mức (Overthinking) bằng kỹ thuật 'Khung giờ lo âu' từ Mayo Clinic",
        "origin": "international",
        "source_name": "Mayo Clinic (Hoa Kỳ)",
        "source_url": "https://www.mayoclinic.org",
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 5,
        "summary": "Thay vì cố cấm bản thân suy nghĩ (điều càng làm suy nghĩ quay lại mạnh hơn), hãy hẹn một khung giờ 15 phút cố định trong ngày để rà soát và phân loại mối lo.",
        "body": (
            "Biên soạn từ tài liệu quản lý lo âu và suy nghĩ lặp lại – Mayo Clinic.\n\n"
            "1. Nghịch lý của việc 'cố không nghĩ nữa'\n"
            "Càng cố ép đầu óc quên đi một nỗi lo, não càng kiểm tra liên tục xem nỗi lo đó đã biến mất chưa — khiến nó càng rõ nét hơn.\n\n"
            "2. Kỹ thuật 'Khung giờ lo âu' (Worry Time) trong 4 bước\n"
            "- Chọn cố định 15 phút mỗi ngày (ví dụ 17h30, không sát giờ ngủ).\n"
            "- Khi một suy nghĩ lo lắng xuất hiện vào buổi sáng hoặc tối muộn, ghi nhanh 1 dòng vào sổ/điện thoại rồi tự nhủ: "
            "'Mình sẽ xử lý chuyện này vào 17h30.'\n"
            "- Đến 17h30, xem lại danh sách: việc nào kiểm soát được thì viết 1 bước hành động nhỏ; việc nào ngoài tầm kiểm soát "
            "thì gạch nhẹ và thực hành buông.\n"
            "- Hết 15 phút, đóng sổ và chuyển ngay sang một hoạt động thể chất hoặc thư giãn."
        ),
    },
    {
        "slug": "intl-11-cleveland-clinic-ky-thuat-tho-hop-box-breathing",
        "title": "Kỹ thuật Thở Hộp (Box Breathing 4-4-4-4): Ổn định hệ thần kinh trong những tình huống áp lực cao",
        "origin": "international",
        "source_name": "Cleveland Clinic (Hoa Kỳ)",
        "source_url": "https://my.clevelandclinic.org",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 4,
        "summary": "Kỹ thuật điều hòa hơi thở 4 nhịp đều đặn giúp kéo sự chú ý ra khỏi căng thẳng tức thì và ổn định nhịp tim chỉ sau 2–4 phút.",
        "body": (
            "Biên soạn từ hướng dẫn thực hành Box Breathing – Cleveland Clinic.\n\n"
            "1. Thở Hộp là gì?\n"
            "Kỹ thuật thở chia thành 4 giai đoạn đều nhau như 4 cạnh của một hình vuông, thường được vận động viên và nhân viên "
            "ứng phó khẩn cấp sử dụng để giữ đầu óc tỉnh táo dưới áp lực.\n\n"
            "2. Thực hành từng bước\n"
            "- Ngồi thẳng lưng thả lỏng vai, thở hết hơi cũ ra.\n"
            "- Hít vào êm bằng mũi đếm 1 – 2 – 3 – 4.\n"
            "- Giữ hơi nhẹ nhàng (không gồng cổ) đếm 1 – 2 – 3 – 4.\n"
            "- Thở ra đều bằng miệng đếm 1 – 2 – 3 – 4.\n"
            "- Nghỉ rỗng phổi nhẹ nhàng đếm 1 – 2 – 3 – 4.\n"
            "- Lặp lại 4–6 vòng. Nếu thấy hơi khó chịu khi giữ hơi 4 giây, bạn có thể rút ngắn thành 3-3-3-3."
        ),
    },
    {
        "slug": "intl-12-johns-hopkins-nghe-thuat-long-biet-on-va-suc-khoe",
        "title": "Khoa học về lòng biết ơn: Cách luyện não bộ nhận diện điều tích cực mà không 'tích cực độc hại'",
        "origin": "international",
        "source_name": "Johns Hopkins Medicine & Greater Good Berkeley",
        "source_url": "https://greatergood.berkeley.edu",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Phân biệt thực hành biết ơn chân thật với ép buộc phải vui vẻ (toxic positivity), kèm phương pháp '3 điều tốt đẹp cụ thể' mỗi tuần.",
        "body": (
            "Biên soạn từ nghiên cứu của Đại học Johns Hopkins và Trung tâm Khoa học Greater Good (UC Berkeley).\n\n"
            "1. Biết ơn không phải là phủ nhận nỗi buồn\n"
            "Tích cực độc hại buộc bạn phải giả vờ ổn khi đang đau. Ngược lại, thực hành biết ơn lành mạnh cho phép hai điều tồn tại "
            "song song: 'Hôm nay là một ngày khó khăn, nhưng mình vẫn trân trọng ly cà phê ấm và sự lắng nghe của người bạn thân.'\n\n"
            "2. Bài tập '3 điều cụ thể' (2–3 lần/tuần)\n"
            "Nghiên cứu cho thấy viết cụ thể 2–3 lần mỗi tuần hiệu quả hơn viết máy móc mỗi ngày:\n"
            "- Ghi rõ sự việc nhỏ đã diễn ra hôm nay.\n"
            "- Ghi rõ vì sao điều đó có ý nghĩa với bạn.\n"
            "- Đọc lại sau 1 tháng để thấy bộ sưu tập những điểm sáng ngay cả trong giai đoạn nhiều thử thách."
        ),
    },
    {
        "slug": "intl-13-mind-uk-cham-soc-ban-than-ngay-nang-luong-thap",
        "title": "Khi năng lượng chạm đáy: Danh sách chăm sóc tối giản cho những ngày quá mệt (Mind UK)",
        "origin": "international",
        "source_name": "Tổ chức Sức khỏe Tâm thần Mind (Vương quốc Anh)",
        "source_url": "https://www.mind.org.uk",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 4,
        "summary": "Thay vì cố thực hiện một danh sách việc dài khiến bản thân thêm tội lỗi, hãy áp dụng 'ngưỡng tối thiểu tử tế' cho những ngày cạn kiệt sức lực.",
        "body": (
            "Biên soạn từ tài liệu tự chăm sóc của tổ chức Mind (Vương quốc Anh).\n\n"
            "1. Quy tắc hạ tiêu chuẩn xuống mức phục hồi\n"
            "Vào những ngày tâm trạng xuống thấp hoặc cơ thể rã rời, yêu cầu bản thân làm việc năng suất 100% chỉ làm tăng cảm giác "
            "thất bại. Mục tiêu của ngày hôm nay chỉ là giữ nhịp sinh học cơ bản ổn định.\n\n"
            "2. 5 hành động tối giản nhất\n"
            "- Uống một ly nước đầy và ăn một bữa đơn giản ấm nóng.\n"
            "- Mở rèm cửa đón ánh sáng tự nhiên 5 phút.\n"
            "- Rửa mặt hoặc tắm nước ấm để làm mới cảm giác cơ thể.\n"
            "- Chỉ chọn ĐÚNG 1 việc nhỏ nhất phải làm hôm nay, dời phần còn lại sang ngày mai.\n"
            "- Nhắn một câu ngắn cho người thân tin cậy: 'Hôm nay mình hơi mệt, chỉ muốn báo bạn một tiếng thôi.'"
        ),
    },
    {
        "slug": "intl-14-apa-kich-hoat-hanh-vi-behavioral-activation",
        "title": "Kích hoạt hành vi (Behavioral Activation): Hành động nhỏ đi trước, động lực sẽ theo sau",
        "origin": "international",
        "source_name": "Hiệp hội Tâm lý học Hoa Kỳ (APA)",
        "source_url": "https://www.apa.org",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 5,
        "summary": "Cơ chế tâm lý đằng sau vòng lặp 'buồn -> thu mình -> càng buồn hơn' và cách phá vỡ bằng những hoạt động siêu nhỏ mang lại cảm giác hoàn thành hoặc dễ chịu.",
        "body": (
            "Biên soạn từ tài liệu Kích hoạt Hành vi (Behavioral Activation) – Hiệp hội Tâm lý học Hoa Kỳ (APA).\n\n"
            "1. Đừng đợi 'có hứng rồi mới làm'\n"
            "Khi tinh thần chùng xuống, não bộ giảm tín hiệu hứng thú khiến ta muốn hủy mọi kế hoạch và nằm yên. Tuy nhiên, "
            "việc tách rời khỏi mọi hoạt động lại càng cắt đứt nguồn nuôi dưỡng tích cực, tạo vòng xoáy mệt mỏi sâu hơn.\n\n"
            "2. Công thức 2 nhóm hoạt động nhỏ\n"
            "- Nhóm Dễ chịu (Pleasure): nghe 1 bài hát yêu thích, tưới cây, ngồi ban công 5 phút.\n"
            "- Nhóm Làm chủ (Mastery): gấp gọn chăn, rửa 3 chiếc bát, trả lời 1 email ngắn.\n"
            "Mỗi ngày chọn 1 việc từ mỗi nhóm ở mức nhỏ nhất bạn làm được. Cảm giác hoàn thành nhỏ sẽ dần khơi lại động lực tự nhiên."
        ),
    },
    {
        "slug": "intl-15-harvard-health-cua-so-chiu-dung-window-of-tolerance",
        "title": "Hiểu 'Cửa sổ chịu đựng' (Window of Tolerance) để điều tiết cảm xúc khi quá kích động hoặc tê liệt",
        "origin": "international",
        "source_name": "TS. Dan Siegel & Harvard Health",
        "source_url": "https://www.health.harvard.edu",
        "category": "Lo âu & Hồi phục",
        "reading_minutes": 6,
        "summary": "Nhận diện hai trạng thái lệch khỏi vùng cân bằng — quá kích hoạt (lo âu, bùng nổ) và suy giảm kích hoạt (tê liệt, trống rỗng) — cùng cách điều hòa phù hợp cho từng trạng thái.",
        "body": (
            "Biên soạn từ khái niệm 'Window of Tolerance' (TS. Dan Siegel) và tài liệu điều tiết thần kinh Harvard Health.\n\n"
            "1. Ba vùng trạng thái của hệ thần kinh\n"
            "- Trong cửa sổ chịu đựng: bạn vẫn có thể thấy buồn hay căng thẳng, nhưng vẫn suy nghĩ rõ ràng và ứng phó được.\n"
            "- Quá kích hoạt (Hyperarousal): tim đập nhanh, lo âu dồn dập, cáu gắt, không ngồi yên được.\n"
            "- Suy giảm kích hoạt (Hypoarousal): trống rỗng, đờ đẫn, mệt rũ, muốn đóng cửa tách biệt hoàn toàn.\n\n"
            "2. Chọn đúng kỹ thuật để quay về vùng cân bằng\n"
            "- Khi quá kích hoạt: cần làm dịu (thở ra dài, rửa mặt nước mát, giảm ánh sáng và tiếng ồn).\n"
            "- Khi suy giảm kích hoạt/tê liệt: cần kích hoạt nhẹ (đứng dậy vươn vai, đi bộ 5 phút, uống nước mát, trò chuyện nhẹ "
            "hoặc chạm vào vật có kết cấu rõ ràng)."
        ),
    },
    {
        "slug": "intl-16-gottman-4-dau-hieu-bao-mon-moi-quan-he",
        "title": "Giao tiếp bền vững trong tình yêu và hôn nhân: Tránh 4 thói quen gây rạn nứt theo Viện Gottman",
        "origin": "international",
        "source_name": "Viện Nghiên cứu Mối quan hệ Gottman (Hoa Kỳ)",
        "source_url": "https://www.gottman.com",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 6,
        "summary": "40 năm nghiên cứu của TS. John Gottman chỉ ra 4 kiểu giao tiếp gây tổn thương (chỉ trích, khinh thường, phòng thủ, im lặng đóng băng) và 4 cách thay thế lành mạnh.",
        "body": (
            "Biên soạn từ nghiên cứu 'Four Horsemen of the Apocalypse' – The Gottman Institute.\n\n"
            "1. Bốn thói quen làm xói mòn sự gắn kết và cách thay thế\n"
            "- Chỉ trích nhân cách ('Anh lúc nào cũng vô tâm') -> Thay bằng nói rõ nhu cầu cụ thể ('Em cần được chia sẻ việc nhà tối nay').\n"
            "- Mỉa mai, khinh thường -> Thay bằng xây dựng văn hóa ghi nhận những điều nhỏ đối phương đã làm tốt.\n"
            "- Đổ lỗi phòng thủ -> Thay bằng nhận phần trách nhiệm nhỏ thuộc về mình để cùng tháo gỡ.\n"
            "- Im lặng đóng băng kéo dài -> Thay bằng xin tạm nghỉ 20 phút tự làm dịu rồi quay lại trò chuyện.\n\n"
            "2. Tỷ lệ vàng 5:1\n"
            "Trong những mối quan hệ bền vững, cứ 1 tương tác căng thẳng lại có ít nhất 5 cử chỉ ấm áp, lắng nghe hoặc trân trọng."
        ),
    },
    {
        "slug": "intl-17-susan-david-su-linh-hoat-cam-xuc-emotional-agility",
        "title": "Linh hoạt cảm xúc (Emotional Agility): Đọc thông điệp từ cảm xúc khó chịu theo TS. Susan David",
        "origin": "international",
        "source_name": "TS. Susan David – Trường Y Harvard",
        "source_url": "https://www.susandavid.com",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Cảm xúc là dữ liệu, không phải mệnh lệnh. Học cách tách câu 'Tôi đang giận' thành 'Tôi đang nhận thấy cảm giác giận dữ' để lựa chọn phản ứng sáng suốt.",
        "body": (
            "Biên soạn từ sách và bài giảng TED 'Emotional Agility' của TS. Susan David (Trường Y Harvard).\n\n"
            "1. Cảm xúc là tín hiệu định hướng, không phải kẻ thù\n"
            "- Cảm giác ghen tị hay buồn bã thường chỉ ra điều bạn thực sự khao khát.\n"
            "- Cảm giác kiệt sức báo hiệu một ranh giới đang bị vượt quá.\n"
            "- Cảm giác tội lỗi nhắc nhở một giá trị quan trọng đối với bạn.\n\n"
            "2. Thay đổi ngôn ngữ nội tâm để tạo khoảng trống\n"
            "Thay vì hòa tan mình vào cảm xúc ('Tôi là kẻ thất bại'), hãy diễn đạt chính xác hơn: "
            "'Tôi đang có cảm giác lo sợ mình sẽ thất bại'. Khoảng lùi ngôn ngữ nhỏ này mở ra không gian cho bạn chọn hành động "
            "phù hợp với giá trị lâu dài thay vì phản ứng bốc đồng."
        ),
    },
    {
        "slug": "intl-18-huberman-anh-sang-sang-som-va-nhip-sinh-hoc",
        "title": "Ánh sáng buổi sáng và nhịp sinh học: Cách đơn giản tăng tỉnh táo ban ngày và ngủ ngon ban đêm",
        "origin": "international",
        "source_name": "Stanford Neurobiology & Sleep Research",
        "source_url": "https://med.stanford.edu",
        "category": "Giấc ngủ",
        "reading_minutes": 4,
        "summary": "Tiếp xúc ánh sáng tự nhiên ngoài trời 10–15 phút trong giờ đầu sau khi thức dậy giúp thiết lập đồng hồ melatonin cho giấc ngủ 14–16 tiếng sau đó.",
        "body": (
            "Biên soạn từ các nghiên cứu thần kinh học về nhịp sinh học (Circadian Rhythm).\n\n"
            "1. Đồng hồ sinh học cần tín hiệu ánh sáng rõ ràng\n"
            "Tế bào cảm quang đặc biệt trong võng mạc đọc cường độ ánh sáng ban mai để báo hiệu cho não bộ bắt đầu chu kỳ tỉnh táo "
            "và hẹn giờ tiết melatonin vào khoảng 14–16 tiếng sau đó.\n\n"
            "2. Thực hành dễ áp dụng hằng ngày\n"
            "- Trong vòng 30–60 phút sau khi thức dậy, bước ra ban công hoặc gần cửa sổ mở (không nhìn thẳng mặt trời) 10 phút.\n"
            "- Chờ 60–90 phút sau khi tỉnh dậy mới uống cà phê để tránh hiện tượng tụt năng lượng mạnh vào đầu giờ chiều.\n"
            "- Buổi tối sau 21 giờ, giảm ánh sáng trần chói và ưu tiên đèn bàn ánh sáng ấm."
        ),
    },
    {
        "slug": "intl-19-who-gan-bo-xa-hoi-va-suc-khoe-tinh-than",
        "title": "Kết nối xã hội là trụ cột sức khỏe: Báo cáo của WHO về phòng chống cô đơn trong thời đại số",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO)",
        "source_url": "https://www.who.int",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 5,
        "summary": "Báo cáo của Ủy ban Kết nối Xã hội WHO nhấn mạnh những tương tác ấm áp đời thực bảo vệ cả sức khỏe tim mạch lẫn sức khỏe tâm thần trước áp lực hiện đại.",
        "body": (
            "Biên soạn từ báo cáo của Ủy ban Kết nối Xã hội – Tổ chức Y tế Thế giới (WHO).\n\n"
            "1. Vì sao kết nối con người quan trọng như ăn ngủ?\n"
            "Con người tiến hóa để sống trong cộng đồng nâng đỡ. Cô đơn kéo dài làm tăng hormone căng thẳng và khiến hệ miễn dịch "
            "cũng như khả năng chịu áp lực tâm lý suy yếu.\n\n"
            "2. Xây dựng 'mạng lưới vi kết nối' hằng ngày\n"
            "- Dành sự hiện diện trọn vẹn (cất điện thoại sang một bên) trong 15 phút ăn cơm hoặc uống cà phê cùng người thân.\n"
            "- Chủ động duy trì 2–3 mối quan hệ tin cậy mà bạn có thể chia sẻ chân thành khi gặp khó khăn.\n"
            "- Tận dụng công nghệ như cầu nối hẹn gặp trực tiếp hoặc trò chuyện giọng nói, thay vì thay thế hoàn toàn giao tiếp thật."
        ),
    },
    {
        "slug": "intl-20-mayo-clinic-nghe-thuat-noi-chuyen-voi-chinh-minh",
        "title": "Chuyển hóa độc thoại nội tâm tiêu cực (Negative Self-Talk) theo hướng dẫn của Mayo Clinic",
        "origin": "international",
        "source_name": "Mayo Clinic (Hoa Kỳ)",
        "source_url": "https://www.mayoclinic.org",
        "category": "Cảm xúc & Tự thương",
        "reading_minutes": 5,
        "summary": "Nhận diện giọng nói phê bình khắc nghiệt trong đầu và cách chuyển đổi câu nói tự hạ thấp sang góc nhìn thực tế, giàu động lực hơn.",
        "body": (
            "Biên soạn từ tài liệu 'Positive Thinking: Stop Negative Self-Talk' – Mayo Clinic.\n\n"
            "1. Bốn dạng độc thoại nội tâm thường gây mệt mỏi\n"
            "- Phóng đại sai sót và thu nhỏ nỗ lực.\n"
            "- Cá nhân hóa: chuyện gì trục trặc cũng tự nhận hết lỗi về mình.\n"
            "- Luôn dự đoán kịch bản xấu nhất.\n"
            "- Tự dán nhãn bản thân bằng những từ cố định ('mình quá kém', 'mình vô dụng').\n\n"
            "2. Bài tập chuyển câu nói nội tâm\n"
            "- Từ 'Mình chưa từng làm điều này, chắc chắn sẽ hỏng' -> 'Đây là cơ hội để mình học thêm một kỹ năng mới, từng bước một.'\n"
            "- Từ 'Mình làm hỏng hết rồi' -> 'Phần này chưa như ý, mình hãy xem lại 1 điểm có thể điều chỉnh cho lần tới.'\n"
            "- Quy tắc kiểm tra: đừng nói với chính mình điều bạn sẽ không bao giờ nỡ nói với một người bạn đang mệt mỏi."
        ),
    },
    {
        "slug": "intl-21-lancet-cham-soc-suc-khoe-tinh-than-du-phong",
        "title": "Chăm sóc sức khỏe tinh thần chủ động theo chuỗi phân tầng: Góc nhìn từ The Lancet",
        "origin": "international",
        "source_name": "The Lancet Commission on Global Mental Health",
        "source_url": "https://www.thelancet.com",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 6,
        "summary": "Sức khỏe tinh thần nằm trên một dải liên tục từ thăng hoa đến khủng hoảng. Can thiệp sớm bằng tự chăm sóc, cộng đồng an toàn và tham vấn chuyên gia giúp ngăn quá tải kéo dài.",
        "body": (
            "Biên soạn từ Báo cáo Ủy ban Sức khỏe Tâm thần Toàn cầu – Tạp chí Y khoa The Lancet.\n\n"
            "1. Sức khỏe tinh thần là một dải liên tục, không phải 'khỏe hẳn' hay 'bệnh hẳn'\n"
            "Mỗi người đều di chuyển qua lại trên dải liên tục này tùy theo áp lực cuộc sống, giấc ngủ, thể chất và điểm tựa xã hội.\n\n"
            "2. Mô hình chăm sóc theo bậc (Stepped Care)\n"
            "- Bậc 1 (Hằng ngày): theo dõi cảm xúc, ngủ đủ giấc, vận động, thư giãn và kết nối xã hội.\n"
            "- Bậc 2 (Khi áp lực tăng): tự sàng lọc tham khảo (PHQ-4, DASS-21), thực hành bài tập CBT/chánh niệm và giảm tải lịch trình.\n"
            "- Bậc 3 (Khi kéo dài hoặc nặng): đặt lịch tham vấn cùng chuyên gia tâm lý hoặc thăm khám bác sĩ chuyên khoa sớm.\n"
            "- Khẩn cấp: luôn ưu tiên an toàn tính mạng và liên hệ hỗ trợ khẩn cấp 115 hoặc người thân ở gần ngay lập tức."
        ),
    },
    {
        "slug": "intl-22-cleveland-clinic-nhung-dau-hieu-co-the-bao-hieu-stress",
        "title": "Khi cơ thể 'lên tiếng' thay cho tâm trí: Hiểu các triệu chứng cơ thể liên quan căng thẳng",
        "origin": "international",
        "source_name": "Cleveland Clinic (Hoa Kỳ)",
        "source_url": "https://my.clevelandclinic.org",
        "category": "Lối sống & Thân-Tâm",
        "reading_minutes": 5,
        "summary": "Giải thích vì sao căng thẳng tâm lý kéo dài có thể gây đau dạ dày, căng hàm, đau mỏi cổ vai gáy và hướng dẫn kết hợp thăm khám thể chất lẫn chăm sóc tinh thần.",
        "body": (
            "Biên soạn từ tài liệu về tác động thể chất của căng thẳng – Cleveland Clinic.\n\n"
            "1. Cơ thể ghi nhớ những áp lực bạn cố phớt lờ\n"
            "Nhiều người nghĩ mình 'vẫn ổn về tinh thần', nhưng cơ thể lại liên tục gửi tín hiệu: đau vùng thượng vị mỗi khi áp lực "
            "công việc, nghiến răng khi ngủ, căng cứng cổ vai gáy hoặc mệt mỏi dù không làm việc nặng.\n\n"
            "2. Cách ứng xử khoa học và an toàn\n"
            "- Luôn thăm khám y khoa khi có triệu chứng thể chất mới hoặc kéo dài để loại trừ nguyên nhân bệnh lý thực thể.\n"
            "- Song song với chăm sóc y tế, rà soát mức độ căng thẳng, lịch nghỉ ngơi và chất lượng giấc ngủ.\n"
            "- Thực hành thả lỏng cơ vai, hàm và thở sâu 2 lần/ngày giúp giảm tích tụ căng cơ âm thầm."
        ),
    },
    {
        "slug": "intl-23-berkeley-nghi-ngoi-sau-7-loai-nghi-ngoi",
        "title": "7 loại nghỉ ngơi (7 Types of Rest): Vì sao ngủ đủ 8 tiếng vẫn thấy mệt mỏi?",
        "origin": "international",
        "source_name": "BS. Saundra Dalton-Smith & Greater Good Berkeley",
        "source_url": "https://greatergood.berkeley.edu",
        "category": "Căng thẳng & Kiệt sức",
        "reading_minutes": 5,
        "summary": "Giấc ngủ chỉ giải quyết nghỉ ngơi thể chất. Để thực sự hồi phục, bạn cần nhận diện mình đang thiếu nghỉ ngơi trí óc, giác quan, cảm xúc, xã hội hay sáng tạo.",
        "body": (
            "Biên soạn từ mô hình 7 loại nghỉ ngơi của BS. Saundra Dalton-Smith.\n\n"
            "1. Bảy dạng nghỉ ngơi thiết yếu\n"
            "- Thể chất: ngủ đủ giấc, kéo giãn nhẹ, massage cơ.\n"
            "- Trí óc: viết mọi việc ra giấy, cho phép khoảng nghỉ ngắn không phải ra quyết định.\n"
            "- Giác quan: tắt màn hình, giảm tiếng ồn và ánh sáng chói trong 15–30 phút.\n"
            "- Cảm xúc: có không gian an toàn để bộc lộ cảm xúc thật thay vì phải luôn 'gồng mình tỏ ra ổn'.\n"
            "- Xã hội: dành thời gian ở bên người mang lại năng lượng dịu nhẹ hoặc ở một mình nạp pin.\n"
            "- Sáng tạo: ngắm thiên nhiên, nghe nhạc, đi dạo mà không cần tạo ra sản phẩm.\n"
            "- Tinh thần/Ý nghĩa: kết nối với giá trị sống, cộng đồng hoặc hoạt động giúp bạn thấy cuộc sống có ý nghĩa.\n\n"
            "2. Tự hỏi cuối ngày: 'Hôm nay mình đang cạn loại năng lượng nào nhất?' để chọn đúng cách nạp pin."
        ),
    },
    {
        "slug": "intl-24-apa-ky-nang-giai-quyet-van-de-khi-choang-ngop",
        "title": "Phương pháp Giải quyết Vấn đề Từng bước (Problem-Solving Therapy) khi mọi thứ rối tung",
        "origin": "international",
        "source_name": "Hiệp hội Tâm lý học Hoa Kỳ (APA)",
        "source_url": "https://www.apa.org",
        "category": "Kỹ năng tâm lý",
        "reading_minutes": 5,
        "summary": "Khung 5 bước thực dụng giúp đưa tâm trí thoát khỏi cảm giác tê liệt khi nhiều rắc rối ập đến cùng lúc.",
        "body": (
            "Biên soạn từ tài liệu Problem-Solving Therapy – Hiệp hội Tâm lý học Hoa Kỳ (APA).\n\n"
            "1. Quy trình 5 bước gỡ rối thực tế\n"
            "- Bước 1 – Chọn ĐÚNG 1 vấn đề cụ thể nhất lúc này (không ôm giải quyết cả 5 chuyện một lúc).\n"
            "- Bước 2 – Liệt kê nhanh 3–4 phương án khả dĩ, kể cả phương án chưa hoàn hảo.\n"
            "- Bước 3 – Cân nhắc ưu/nhược điểm ngắn gọn của từng phương án trong 5 phút.\n"
            "- Bước 4 – Chọn 1 bước nhỏ nhất có thể làm trong vòng 24 giờ tới.\n"
            "- Bước 5 – Thử nghiệm và điều chỉnh nhẹ nhàng sau khi làm xong thay vì tự trách nếu chưa hoàn hảo.\n\n"
            "2. Giá trị của hành động nhỏ\n"
            "Chỉ một bước đi rõ ràng cũng đủ chuyển não bộ từ trạng thái 'bất lực' sang trạng thái 'có khả năng xoay xở'."
        ),
    },
    {
        "slug": "intl-25-who-nguoi-than-dong-hanh-khi-ban-be-gap-kho-khan",
        "title": "Cách lắng nghe và nâng đỡ khi người thân hoặc bạn bè đang trải qua giai đoạn khó khăn (WHO)",
        "origin": "international",
        "source_name": "Tổ chức Y tế Thế giới (WHO) – Sơ cứu Tâm lý (PFA)",
        "source_url": "https://www.who.int/publications/i/item/9789241548205",
        "category": "Mối quan hệ & Giao tiếp",
        "reading_minutes": 5,
        "summary": "Nguyên tắc Sơ cứu Tâm lý (Look – Listen – Link) của WHO giúp bạn hiện diện ấm áp, tránh những câu khuyên sáo rỗng và biết cách kết nối hỗ trợ chuyên môn khi cần.",
        "body": (
            "Biên soạn từ Cẩm nang Sơ cứu Tâm lý (Psychological First Aid – PFA) của Tổ chức Y tế Thế giới (WHO).\n\n"
            "1. Ba nguyên tắc vàng: Quan sát – Lắng nghe – Kết nối (Look – Listen – Link)\n"
            "- Quan sát: chú ý sự an toàn và những dấu hiệu kiệt sức hay thu mình ở người thân.\n"
            "- Lắng nghe: hỏi thăm nhẹ nhàng, ngồi cạnh họ trong bình tĩnh và không ép buộc họ phải kể chi tiết nếu chưa sẵn sàng.\n"
            "- Kết nối: hỗ trợ họ tiếp cận nguồn nâng đỡ thiết thực (gia đình, chuyên gia tâm lý, cơ sở y tế).\n\n"
            "2. Nên nói gì và nên tránh nói gì?\n"
            "- Tránh: 'Có gì đâu mà buồn', 'Nhiều người còn khổ hơn cậu', 'Cố lên là hết ngay ấy mà'.\n"
            "- Nên nói: 'Nghe thật sự không dễ dàng chút nào. Mình ở đây lắng nghe cậu', 'Cậu có muốn mình đi cùng đến gặp chuyên gia không?'\n"
            "- Nếu người thân có dấu hiệu nguy cơ tự hại cấp bách, tuyệt đối không để họ ở một mình và gọi hỗ trợ y tế khẩn cấp 115 ngay."
        ),
    },
]

_SEED_BY_SLUG: Dict[str, Dict[str, Any]] = {item["slug"]: item for item in KNOWLEDGE_ARTICLES_SEED}


def _estimate_reading_minutes(body: str) -> int:
    words = len((body or "").split())
    return max(2, min(15, round(words / 165) or 3))


def infer_knowledge_meta(slug: str, title: str, body: str) -> Dict[str, Any]:
    """Trả về metadata chuẩn hóa (origin, source_name, category, reading_minutes, summary)."""
    seeded = _SEED_BY_SLUG.get(slug)
    if seeded:
        return {
            "origin": seeded["origin"],
            "source_name": seeded["source_name"],
            "source_url": seeded.get("source_url"),
            "category": seeded["category"],
            "reading_minutes": seeded["reading_minutes"],
            "summary": seeded["summary"],
        }

    slug_low = (slug or "").lower()
    if slug_low.startswith("vn-"):
        origin = "vietnam"
    elif slug_low.startswith("intl-"):
        origin = "international"
    else:
        origin = "platform"

    lines = [ln.strip() for ln in (body or "").splitlines() if ln.strip()]
    source_name = "Thư viện Kiến thức Mind Trace"
    if lines and lines[0].lower().startswith("nguồn"):
        source_name = lines[0].split(":", 1)[-1].strip().rstrip(".") or source_name

    # Build a crisp summary from the first non-heading paragraph
    summary_candidates = [
        ln for ln in lines
        if not ln.lower().startswith("nguồn") and not ln.startswith("1.") and not ln.startswith("-")
    ]
    raw_summary = summary_candidates[0] if summary_candidates else (title or "")
    summary = raw_summary[:180] + ("…" if len(raw_summary) > 180 else "")

    return {
        "origin": origin,
        "source_name": source_name,
        "source_url": None,
        "category": "Kiến thức tâm lý",
        "reading_minutes": _estimate_reading_minutes(body),
        "summary": summary,
    }


def serialize_knowledge_article(row: KnowledgeArticle) -> Dict[str, Any]:
    """Serialize KnowledgeArticle giữ tương thích ngược hoàn toàn + bổ sung metadata cho UI & RAG."""
    meta = infer_knowledge_meta(row.slug, row.title, row.body)
    return {
        "id": row.id,
        "slug": row.slug,
        "title": row.title,
        "body": row.body,
        "published_at": row.published_at.isoformat() if row.published_at else None,
        **meta,
    }


def seed_default_knowledge_articles(db: Session) -> Tuple[int, int]:
    """Idempotent seed 50 bài kiến thức chuẩn mực (25 VN + 25 Quốc tế) ở trạng thái published.

    Trả về `(created_count, updated_count)`. Không ghi đè bài do Admin tự biên tập nếu slug khác.
    """
    existing_rows = {
        row.slug: row
        for row in db.query(KnowledgeArticle).filter(
            KnowledgeArticle.slug.in_(list(_SEED_BY_SLUG.keys()))
        ).all()
    }

    now = datetime.now(timezone.utc)
    created = 0
    updated = 0

    for idx, item in enumerate(KNOWLEDGE_ARTICLES_SEED):
        slug = item["slug"]
        pub_time = now - timedelta(minutes=idx * 5)
        existing = existing_rows.get(slug)
        if existing is None:
            db.add(
                KnowledgeArticle(
                    slug=slug,
                    title=item["title"],
                    body=item["body"],
                    status="published",
                    published_at=pub_time,
                )
            )
            created += 1
        else:
            changed = False
            if existing.title != item["title"]:
                existing.title = item["title"]
                changed = True
            if existing.body != item["body"]:
                existing.body = item["body"]
                changed = True
            if existing.status != "published":
                existing.status = "published"
                existing.published_at = existing.published_at or pub_time
                changed = True
            if changed:
                updated += 1

    if created or updated:
        db.commit()
    return created, updated
