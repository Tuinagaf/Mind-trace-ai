FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN useradd --create-home --shell /bin/bash appuser

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
COPY scripts ./scripts

RUN mkdir -p /app/uploads/community /app/uploads/expert_evidence /app/data && \
    chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && if [ \"${AUTO_SEED_DEMO:-false}\" = \"true\" ]; then PYTHONPATH=. python scripts/seed_demo_e2e.py; fi && uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 --proxy-headers"]
