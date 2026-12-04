FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /srv/chronoflow

COPY requirements.txt ./requirements.txt
RUN python -m pip install --index-url https://mirrors.aliyun.com/pypi/simple/ -r requirements.txt \
    && python -m pip install --index-url https://mirrors.aliyun.com/pypi/simple/ --no-deps alibabacloud_cloudauth20190307==2.0.3

COPY requirements-integrations.txt ./requirements-integrations.txt
RUN python -m pip install --index-url https://mirrors.aliyun.com/pypi/simple/ --no-deps -r requirements-integrations.txt

COPY app ./app
COPY create_admin.py alembic.ini ./
COPY migrations ./migrations

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
