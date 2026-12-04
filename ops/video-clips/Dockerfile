FROM node:20-alpine

# yt-dlp 는 YouTube 의 n challenge 를 풀 때 JS 런타임이 필요하다.
# node 로는 풀리지 않고 deno 가 있어야 스트림 주소를 받을 수 있다.
RUN apk add --no-cache ffmpeg deno python3 py3-pip

# yt-dlp 는 YouTube 가 바뀔 때마다 따라 고친다. 몇 달 묵은 판은 챌린지를 못 풀어 새 클립이
# 모두 502 가 된다(2026-12-03, 2026.08.19 판). 그래서 빌드할 때마다 pip 로 최신을 받는다.
# [default] 는 그 판과 맞는 챌린지 풀이 스크립트(yt-dlp-ejs)를 함께 깔아, 실행 중에 GitHub 에서
# 받은 최신 스크립트와 판이 어긋나는 일을 막는다.
# YTDLP_REFRESH 가 바뀌면 이 층의 빌드 캐시가 깨진다. CI 는 빌드 날짜를 넣는다.
ARG YTDLP_REFRESH=manual
RUN echo "yt-dlp refresh: ${YTDLP_REFRESH}" \
 && pip3 install --no-cache-dir --break-system-packages --upgrade "yt-dlp[default]" \
 && yt-dlp --version \
 && deno --version

WORKDIR /app

COPY server.mjs media-key.mjs ./

CMD ["node", "server.mjs"]
