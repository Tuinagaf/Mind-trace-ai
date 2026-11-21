import json
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_db, get_current_user
from app.models.models import Questionnaire, QuestionnaireQuestion, ScreeningResult, User
from app.schemas.schemas import QuestionnaireSubmit, ScreeningResultOut
from app.services.screening_service import ScreeningService

router = APIRouter(prefix="/questionnaires", tags=["Questionnaires & Screening"])


@router.get("")
def list_questionnaires(db: Session = Depends(get_db)):
    questionnaires = db.query(Questionnaire).filter(Questionnaire.is_active == True).all()
    results = []
    for q in questionnaires:
        results.append({
            "id": q.id,
            "code": q.code,
            "title": q.title,
            "description": q.description,
            "disclaimer": q.disclaimer,
            "estimated_minutes": q.estimated_minutes,
            "questions_count": len(q.questions),
        })
    return results


@router.get("/{q_id}")
def get_questionnaire(q_id: str, db: Session = Depends(get_db)):
    q = db.query(Questionnaire).filter(
        (Questionnaire.id == q_id) | (Questionnaire.code == q_id.upper())
    ).first()
    if not q:
        raise HTTPException(status_code=404, detail="Không tìm thấy bảng câu hỏi trắc nghiệm.")

    questions = (
        db.query(QuestionnaireQuestion)
        .filter(QuestionnaireQuestion.questionnaire_id == q.id)
        .order_by(QuestionnaireQuestion.order.asc())
        .all()
    )

    options = [
        {"value": 0, "label": "Không bao giờ"},
        {"value": 1, "label": "Vài ngày"},
        {"value": 2, "label": "Hơn một nửa số ngày"},
        {"value": 3, "label": "Gần như mỗi ngày"},
    ]

    return {
        "id": q.id,
        "code": q.code,
        "title": q.title,
        "description": q.description,
        "disclaimer": q.disclaimer,
        "estimated_minutes": q.estimated_minutes,
        "options": options,
        "questions": [
            {
                "id": qq.id,
                "order": qq.order,
                "text": qq.text,
                "subtext": qq.subtext,
            }
            for qq in questions
        ],
    }


@router.post("/{q_id}/submit", response_model=ScreeningResultOut)
def submit_questionnaire(
    q_id: str,
    submission: QuestionnaireSubmit,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    q = db.query(Questionnaire).filter(
        (Questionnaire.id == q_id) | (Questionnaire.code == q_id.upper())
    ).first()
    if not q:
        raise HTTPException(status_code=404, detail="Không tìm thấy thang đo.")

    # Rule-based calculation (AI NEVER overrides scores)
    if q.code == "PHQ-9":
        eval_result = ScreeningService.evaluate_phq9(submission.answers)
    elif q.code == "GAD-7":
        eval_result = ScreeningService.evaluate_gad7(submission.answers)
    else:
        total = sum(submission.answers.values())
        eval_result = {
            "score": total,
            "max_score": len(submission.answers) * 3,
            "severity_level": "standard",
            "severity_label_vi": "Tiêu chuẩn",
            "interpretation_vi": f"Tổng điểm đánh giá là {total}.",
            "recommendations_vi": ["Theo dõi và sinh hoạt điều độ."],
            "is_crisis_signal": False,
        }

    # Save persisted record
    record = ScreeningResult(
        user_id=current_user.id,
        questionnaire_code=q.code,
        score=eval_result["score"],
        max_score=eval_result["max_score"],
        severity_level=eval_result["severity_level"],
        interpretation=eval_result["interpretation_vi"],
        recommendations_json=json.dumps(eval_result["recommendations_vi"]),
        is_crisis_signal=eval_result["is_crisis_signal"],
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return ScreeningResultOut(
        id=record.id,
        questionnaire_code=record.questionnaire_code,
        score=record.score,
        max_score=record.max_score,
        severity_level=record.severity_level,
        severity_label_vi=eval_result["severity_label_vi"],
        interpretation_vi=record.interpretation,
        recommendations_vi=eval_result["recommendations_vi"],
        is_crisis_signal=record.is_crisis_signal,
        created_at=record.created_at,
    )


@router.get("/user/results", response_model=List[ScreeningResultOut])
def get_user_screening_results(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    results = (
        db.query(ScreeningResult)
        .filter(ScreeningResult.user_id == current_user.id)
        .order_by(ScreeningResult.created_at.desc())
        .all()
    )

    out = []
    for r in results:
        recs = json.loads(r.recommendations_json) if r.recommendations_json else []
        out.append(
            ScreeningResultOut(
                id=r.id,
                questionnaire_code=r.questionnaire_code,
                score=r.score,
                max_score=r.max_score,
                severity_level=r.severity_level,
                severity_label_vi=r.severity_level,
                interpretation_vi=r.interpretation,
                recommendations_vi=recs,
                is_crisis_signal=r.is_crisis_signal,
                created_at=r.created_at,
            )
        )
    return out

