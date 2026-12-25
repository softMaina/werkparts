FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv/werkparts
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home werk
COPY *.py ./
COPY public ./public
USER werk
EXPOSE 8000
CMD ["gunicorn","--bind=0.0.0.0:8000","--threads=8","--workers=1","app:app"]
