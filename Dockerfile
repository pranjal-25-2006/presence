# The Presence video worker: the same app, plus everything the video engine needs
# (Python, Whisper, ffmpeg, Chrome, fonts). Vercel can't run these, so this machine does.
# See WORKER.md for how to host it and connect it to the live site.
FROM node:22-bookworm-slim

# msttcorefonts (Impact, Arial Black for captions) lives in Debian's contrib section
RUN sed -i 's/Components: main/Components: main contrib/' /etc/apt/sources.list.d/debian.sources \
 && echo "ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula select true" | debconf-set-selections \
 && apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv ffmpeg chromium poppler-utils \
      ttf-mscorefonts-installer fonts-noto-color-emoji fontconfig ca-certificates \
 && fc-cache -f && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python engine
COPY engine/requirements.txt engine/requirements.txt
RUN python3 -m venv /opt/engine \
 && /opt/engine/bin/pip install --no-cache-dir -r engine/requirements.txt

# Web app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3100 \
    ENGINE_PYTHON=/opt/engine/bin/python \
    BROWSER_PATH=/usr/bin/chromium \
    STORAGE_DIR=/data \
    PUBLISHER=off \
    WHISPER_MODEL=small

# Uploaded and edited videos live here: mount a persistent disk at /data
VOLUME /data
EXPOSE 3100
CMD ["npm", "start"]
