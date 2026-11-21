"""Provider giả lập (mặc định) trả phản hồi cố định theo hash đầu vào."""

import hashlib
from typing import List


_MOCK_REPLIES = (
    "Cảm ơn bạn đã chia sẻ. Mình luôn ở đây lắng nghe bạn một cách an toàn và không phán xét.",
    "Mình hiểu điều bạn đang trải qua có thể khiến bạn thấy nặng nề. Bạn có thể hít thở chậm vài nhịp cùng mình không?",
    "Ghi nhận cảm xúc hiện tại là một bước quan trọng để chăm sóc bản thân. Bạn muốn chia sẻ thêm điều gì không?",
    "Mình đang lắng nghe bạn. Nếu cần, hãy cho phép bản thân nghỉ ngơi một chút hôm nay nhé.",
)


class MockAIProvider:
    name: str = "mock"

    def __init__(self) -> None:
        self.calls: int = 0

    def generate(self, *, task_type: str, prompt: str, context: List[str]) -> str:
        self.calls += 1
        digest = hashlib.sha256(f"{task_type}:{prompt}:{len(context)}".encode("utf-8")).digest()
        idx = digest[0] % len(_MOCK_REPLIES)
        return _MOCK_REPLIES[idx]
