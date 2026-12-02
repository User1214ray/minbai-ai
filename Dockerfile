FROM node:22-alpine AS frontend
WORKDIR /work
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/server
COPY server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server/*.py ./
COPY server/data/ ./data/
COPY --from=frontend /work/dist /app/web/dist
USER 65534
EXPOSE 8091
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8091","--no-access-log","--no-proxy-headers"]
