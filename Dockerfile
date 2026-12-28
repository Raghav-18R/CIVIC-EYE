FROM node:22-bookworm-slim AS node
FROM python:3.13-slim-bookworm
COPY --from=node /usr/local/ /usr/local/
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV FFMPEG_BIN=/usr/bin/ffmpeg
COPY requirements-vision.txt ./
RUN pip install --no-cache-dir --only-binary=:all: -r requirements-vision.txt
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit
COPY prisma ./prisma
RUN npm run db:generate
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
COPY server ./server
ARG VITE_CLOUD_MEDIA=false
RUN npm run build
COPY deploy/model.py ./deploy/model.py
RUN python deploy/model.py
RUN python -B -c "import sys; sys.path.insert(0,'server'); from learned import model; model()" && useradd -m -u 10001 civic && install -d -m 700 -o civic /app/data/media
USER civic
ENV NODE_ENV=production PORT=8799
EXPOSE 8799
HEALTHCHECK --start-period=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","--import","tsx","server/index.ts"]
