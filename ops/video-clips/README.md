# ClassicMap 비교 클립 저장소

이 서비스는 비교할 원본 영상 구간을 MP4로 생성하고 검증한 뒤 홈서버에 저장합니다. 브라우저에는 잘린 파일만 전달하므로 플레이어 시간과 네트워크 전송 범위가 선택한 구간으로 제한됩니다.

## 서버 설치

1. 이 디렉터리를 `/home/kdh/Classicmap/video-clips`에 복사합니다.
2. 32자 이상의 생성 전용 토큰을 환경 변수로 설정한 뒤 실행합니다.

```bash
export CLIP_BUILD_TOKEN='<secret-manager에서 주입한 값>'
docker compose up -d --build
```

<!-- prettier-ignore -->
토큰 값은 저장소, manifest, 보고서에 기록하지 않습니다.
3. `kang1027.com` Caddy 블록에서 일반 `/classicmap*` 경로보다 앞에 다음 경로를 추가합니다.

```caddyfile
@classicmap_video_clips path /classicmap/clips/*
handle @classicmap_video_clips {
  uri strip_prefix /classicmap/clips
  reverse_proxy 127.0.0.1:3200
}
```

클리퍼 프로세스는 계속 `127.0.0.1`에만 바인딩됩니다. Caddy가 공개 경로를 제한하고 프록시합니다.

공개 GET은 이미 검증되어 캐시에 존재하는 클립만 제공합니다. 캐시 미스에서 새 영상을 생성하려면 `CLIP_BUILD_TOKEN`과 일치하는 Bearer 토큰이 필요합니다. 따라서 공개 경로만 호출해서 임의 영상으로 CPU와 디스크를 사용할 수 없습니다. 생성 요청은 11자의 YouTube 영상 ID와 최대 600초 구간만 허용합니다. 같은 클립의 동시 생성 요청은 하나로 합치며, 완성된 파일은 HTTP Range로 제공합니다.

## 이미지 반영

운영 클리퍼는 집 서버 k3s 의 `deploy/clipper`(네임스페이스 `homeserver`)다. 이미지는
`.github/workflows/build-clipper-image.yml` 이 `ghcr.io/classicmap/classicmap-video-clipper` 로 굽는다.
`ops/video-clips` 가 main 에 들어갈 때와 **매달 1일**, 손으로는 Actions 의 workflow_dispatch 로 돈다.
태그는 `ytdlp-YYYYMMDD`(빌드 날), `sha-<커밋>`, `latest` 셋이다.

yt-dlp 는 YouTube 가 바뀔 때마다 따라 고친다. 이미지가 몇 달 묵으면 챌린지를 못 풀어 캐시에 없는
클립 요청이 모두 502 가 된다(2026-12-03, 2026.08.19 판, deno 오류 `a.addOnDisposeCallback is not a function`).
Dockerfile 은 빌드할 때마다 `yt-dlp[default]` 최신과 그 판에 맞는 챌린지 풀이(yt-dlp-ejs)를 받는다.

새 날짜 태그로 바꾸고, 옛 태그는 되돌릴 수 있게 남겨 둔다.

```bash
kubectl -n homeserver set image deploy/clipper clipper=ghcr.io/classicmap/classicmap-video-clipper:ytdlp-YYYYMMDD
kubectl -n homeserver rollout status deploy/clipper
# 되돌리기: kubectl -n homeserver rollout undo deploy/clipper
```

반영한 뒤 캐시에 없는 구간을 빌드 토큰으로 하나 요청해 200 과 Range 206 이 오는지 본다.
음량 곡선 Job(`ClassicMap_back/deploy/loudness-measure-job.yaml`)도 클리퍼 이미지의 ffmpeg 를 쓴다.
ffmpeg 판이 바뀌면 그쪽 analyzer_version 을 올릴지 본다.

## 원본 보관

클리퍼는 클립을 자를 때 YouTube 원본 전체를 받는다. 이 원본은 지우지 않고 `originals/` 에 보관한다.
영상이 내려가도 클립을 다시 자를 수 있고, 나중에 전곡을 서빙할 바탕이 된다.

- 위치: `$CLIP_CACHE_DIR/originals/{videoId}-{포맷 해시}.mp4`(운영은 맥미니 외장 SSD
  `/Volumes/kang1028/gonghunt-garage/clipper-cache/originals`). 포맷 해시는 `YTDLP_FORMAT` 의
  SHA-256 앞 12자다. 운영 포맷(720p 이하 avc1 + m4a)은 `4efd52176fa3`.
- 나이로 지우지 않는다. 받다 끊긴 `.tmp.` 파일만 1시간 뒤 지운다.
- 보관하기 전에 본다: 영상·소리가 다 있는지, 둘 길이가 1.5초 안으로 맞는지, 패킷을 끝까지 읽히는지,
  `YTDLP_FORMAT` 의 첫 선택(영상+소리 따로 받아 합침, format_id 에 `+`)으로 받았는지. 뒤쪽 대안(합본
  하나, 대개 360p)으로 떨어졌으면 이번 자르기에만 쓰고 `sources/` 에 24시간 둔다.
- 보관본에서 자르다 실패하면 원본을 다시 본다. 원본이 망가졌으면 `originals/quarantine/` 으로 옮기고
  한 번 다시 받아 자른다. 원본이 멀쩡하면 요청 쪽 문제로 보고 그대로 실패한다.
- `sources/` 는 보관 모드에서도 예전처럼 정리한다(`.tmp.` 1시간, 나머지 `CLIP_SOURCE_MAX_AGE_HOURS`).
- 원본을 새로 받기 전에 `df -Pk` 로 남은 공간을 본다. `CLIP_SOURCE_MIN_FREE_GB`(기본 50) 밑이면
  새로 받기만 멈추고 `507` 과 `[clipper] source-storage-low` 로그를 남긴다. 이미 있는 클립을 내주거나
  보관본에서 자르는 일은 계속한다. node `fs.statfs` 는 이 virtiofs 마운트에서 256배 크게 읽어 쓰지 않는다.
- `OPS_ALERT_SLACK_WEBHOOK_URL` 이 있으면 하한에 걸릴 때 Slack #ops 로 알린다(한 시간에 한 번).
  맥미니 `ops_notify` 와 같은 웹훅이고 `secret/gonghunt-web` 에 있다.
- 같은 SSD 를 다른 서비스(garage)도 쓴다. 클립과 원본은 이 SSD 하나에만 있으니 백업 계획을 따로 둔다.

| 환경 변수                     | 기본값                      | 뜻                                                    |
| ----------------------------- | --------------------------- | ----------------------------------------------------- |
| `CLIP_SOURCE_ARCHIVE`         | `on`                        | `off` 면 예전처럼 `sources/` 에 받고 24시간 뒤 지운다 |
| `CLIP_SOURCE_ARCHIVE_DIR`     | `$CLIP_CACHE_DIR/originals` | 보관 폴더                                             |
| `CLIP_SOURCE_MIN_FREE_GB`     | `50`                        | 새로 받기를 멈추는 남은 공간(10⁹ 바이트), 숫자만      |
| `CLIP_SOURCE_ARCHIVE_KEY`     | 없음                        | 보관본 이름의 포맷 해시를 고정(소문자 16진 12자)      |
| `OPS_ALERT_SLACK_WEBHOOK_URL` | 없음                        | 하한 알림을 보낼 Slack 웹훅                           |

Slack 알림을 켜려면 Deployment 에 웹훅을 붙인다(값은 출력하지 않는다).

```bash
kubectl -n homeserver set env deploy/clipper --from=secret/gonghunt-web --keys=OPS_ALERT_SLACK_WEBHOOK_URL
```

옛 이미지로 `rollout undo` 해도 옛 코드는 `sources/` 만 정리하므로 보관본은 남는다.

### YouTube 가 다시 인코딩해 720p 를 못 받는 영상

YouTube 가 영상을 다시 인코딩하면 크기가 바뀐다(예 708x720 → 720x732). 높이가 720 을 넘으면
`YTDLP_FORMAT` 의 `height<=720` 에 720p 가 걸리지 않아 480p(135+140)로 떨어진다. 소리(140)는 같다.

- `YTDLP_FORMAT` 은 보관본 이름을 바꾸지 않게 다룬다(2026-12-05 결정). 포맷 해시가 바뀌면
  `originals/` 의 보관본을 못 찾는다. 이런 영상이 새로 들어와도 영상 화질만 480p 로 떨어진다.
  2026-12-12 에 소리를 AAC 로 좁히면서 `YTDLP_FORMAT` 을 바꿨다. 보관본 이름은
  `CLIP_SOURCE_ARCHIVE_KEY=4efd52176fa3` 로 고정해 그대로 찾는다(아래 「소리는 AAC 만」).
- 이미 클립이 있는 영상은 손으로 720p 를 넣는다. 같은 해시 이름으로 두면 클리퍼가 그 보관본을 쓴다.
  1. `yt-dlp -f 136+140 --merge-output-format mp4` 로 720p avc1 + 소리를 받는다.
  2. 운영 클립과 같은 원본인지 본다. 길이가 `performance_sources.source_duration_ms` 와 2초(또는 1%) 안이고,
     클립 앞 10초(조용하면 30초) 소리와 원본의 상호상관이 0.8 이상, 어긋남이 500ms 안이어야 한다.
     같은 원본이면 보통 1.0·0ms 가 나온다.
  3. `originals/{videoId}-4efd52176fa3.mp4` 로 넣고, 받기 기록에 `archived_manual` 과 이유를 남긴다.
- 맥미니 `~/classicmap-archive/place_manual.py <videoId> <파일> <메모>` 가 2·3 을 한다(`README.md` 참고).
  2026-12-05 에 `uZM5scZkm_Y`·`OiVOvVao2v4`·`HzT8ZL0Gvz8` 셋을 이렇게 넣었다.

### 소리는 AAC 만 (2026-12-12)

m4a 소리 중에 5.1 E-AC-3(`ec-3`)가 있는 영상이 있다. 옛 `YTDLP_FORMAT` 의 `bestaudio[ext=m4a]` 는
그 소리를 먼저 골랐고, 크롬·안드로이드는 mp4 안의 E-AC-3 를 틀지 못해 소리 없는 클립이 됐다
(비창 도브간 `j9Npcf6prWU`). 이제 두 겹으로 막는다.

- `YTDLP_FORMAT` 이 소리를 `acodec^=mp4a`(AAC)로 좁힌다.
- 원본 검사(`checkSourceProbe`)가 AAC 가 아닌 소리를 거절한다. 새로 받은 원본이면 그 클립 요청이
  실패하고, 보관본에서 자르다 실패해 다시 볼 때 걸리면 `quarantine/` 으로 옮기고 다시 받는다.

운영 반영(이미지와 환경 변수 둘 다 바꾼다). 이미지를 먼저 바꾸고 환경 변수를 나중에 바꾼다.
새 이미지는 `CLIP_SOURCE_ARCHIVE_KEY` 가 없으면 지금처럼 `YTDLP_FORMAT` 해시를 쓰니, 순서대로 하면
어느 순간에도 보관본 이름이 `4efd52176fa3` 로 같다.

```bash
kubectl -n homeserver set image deploy/clipper clipper=ghcr.io/classicmap/classicmap-video-clipper:ytdlp-YYYYMMDD
kubectl -n homeserver rollout status deploy/clipper
kubectl -n homeserver set env deploy/clipper \
  CLIP_SOURCE_ARCHIVE_KEY=4efd52176fa3 \
  'YTDLP_FORMAT=bestvideo[ext=mp4][vcodec^=avc1][height<=720]+bestaudio[ext=m4a][acodec^=mp4a]/best[ext=mp4][vcodec^=avc1][acodec^=mp4a]/best[ext=mp4]'
kubectl -n homeserver rollout status deploy/clipper
```

반영한 뒤 보관본이 있는 영상의 캐시에 없는 구간 하나를 빌드 토큰으로 요청해, 새로 받지 않고(로그에
yt-dlp 없음) 200 이 오는지 본다.

## 전곡 파일(media)

보관 원본 전체를 그대로 내주는 파일이다(2026-12 소스 체계 2단계). 클립과 달리 GET 으로 만들지 않는다.
맥미니에서 `build-media.mjs` 로 만들어 `media/` 에 넣고, 클리퍼는 이미 있는 파일만 내준다.

- 공개 주소: `https://kang1027.com/classicmap/clips/media/{key}`. `/classicmap/clips/*` 가 접두사를 떼고
  클리퍼로 가므로 라우팅은 그대로다.
- 키: `{videoId}.{sha256 앞 12자}.{profile}.mp4`(정규식 `^[A-Za-z0-9_-]{11}\.[0-9a-f]{12}\.v[0-9a-z-]+\.mp4$`).
  내용 해시가 키에 들어가 같은 키의 내용은 바뀌지 않는다. 다시 만들면 새 키다.
- 위치: `$CLIP_MEDIA_DIR`(기본 `$CLIP_CACHE_DIR/media`). 운영 맥미니 경로는
  `/Volumes/kang1028/gonghunt-garage/clipper-cache/media`.
- 응답: GET·HEAD, Range, `Cache-Control: public, max-age=2592000, immutable`, ETag(sha256),
  `If-None-Match`(304)·`If-Range`. 키 규칙은 서버와 build-media 가 같이 쓰는 `media-key.mjs` 에 있다.
  사이드카(`{key 의 .mp4 를 .metadata.json 으로}`)가 있고 그 `storageKey`·`fileSize` 가 파일과 맞을 때만 내준다.
  복사 중인 파일이 30일 캐시에 붙잡히지 않게 하려는 것이다. 없으면 `404` + `Cache-Control: no-store`.
- 600초 클립 경로와 그 검사(`MAX_CLIP_SECONDS`)는 `/media/` 와 상관없다.

### 만들기(`build-media.mjs`, 프로필 `v2-fs720`)

원본마다 한 번에 하나씩 이렇게 한다.

1. 원본(`originals/{videoId}-{포맷 해시}.mp4`)이 h264 720p 이하 + aac 인지 보고, 길이를 DB 원본 길이와 2초 안으로 대조한다.
2. 리먹스: `-map 0:v:0 -map 0:a:0 -c copy -movflags +faststart`. 재인코딩이 없어 시간축이 그대로다.
   `--clone` 이면 원본이 이미 리먹스한 꼴(영상·소리 하나씩, `moov` 가 `mdat` 앞, 상한 안)이고 패킷을 끝까지
   읽어 오류가 없을 때 리먹스 대신 APFS 복제(`cp -c`)로 둔다. 리먹스 결과와 패킷이 같고(2026-12 실측 17개:
   패킷 md5·프레임 수·길이 같음, 크기만 +53B), 같은 볼륨 안에서는 자리를 더 차지하지 않는다. 키의 해시는
   원본 sha256 이 되고 사이드카 `method` 가 `clone` 이다. 적재 줄 칸은 그대로다.
   - 작업 폴더(`--work-dir`)·`--out-dir`·`originals` 가 같은 APFS 볼륨이어야 복제된다. 볼륨이 다르면 `cp` 가
     일반 복사로 넘어가 원래 크기만큼 차지한다.
   - 복제본도 다른 디스크·R2 로 백업하면 원래 크기만큼 차지한다. 백업 용량은 논리 크기로 어림한다.
   - 원본을 지워도 복제본이 남아 있으면 자리가 돌아오지 않는다(둘 다 지워야 돌아온다).
   - 패킷 읽기에 오류가 있으면 그 원본은 실패로 둔다(다시 받을 일).
3. 크기가 상한(기본 10진 480MB, `--max-bytes`)을 넘으면 영상만 libx264 2-pass(`-preset slow`, 720p 유지,
   키프레임 4초, `-fps_mode passthrough`)로 다시 만든다. 소리는 copy. 목표는 `480MB×8 ÷ 길이 − 실제 소리 비트레이트`
   의 97% 다. 결과가 그래도 넘으면 6% 낮춰 한 번 더 하고, 그래도 넘으면 실패다. 목표가 450kbps 밑(약 2시간 넘음)이면
   한 파일에 넣지 않고 실패한다(악장별로 나눌 일).
   `--scale-down` 이면 450kbps 밑일 때 720p 원본을 480p 로 낮춰(`-vf scale=-2:480`, 원본이 480p 이하면 그대로) 한 파일에
   넣고, 150kbps 밑이면 그때도 실패한다. 2026-12 긴 영상 시험에서 같은 비트레이트면 480p 가 720p 보다 덜 뭉개졌고, 이런
   영상은 원본부터 300~600kbps 라 원본과 차이가 작았다. 사이드카 `encoding.scaledHeight` 와 적재 줄의 probe 높이에 낮춘
   크기가 남는다. 키 프로필(`v2-fs720`)은 그대로다(720p 이하라는 뜻).
4. 파일 앞 box 를 읽어 `moov` 가 `mdat` 앞인지 본다. 원본과 영상·소리의 시작 시각·길이·프레임 수·화면 크기를 대조한다(낮춘 파일은 목표 높이·원본 비율).
5. sha256 으로 키를 정한다.
6. 옛 클립(`--clips-dir` 의 파일, 없으면 `--clip-base-url` 공개 주소)을 최대 3개 골라 클립 1~11초 소리를
   만든 파일의 예상 위치 ±5초에서 상호상관(8kHz)으로 찾는다. 맞은 클립 가운데 가장 크게 어긋난 값을
   `timelineOffsetMs` 로 쓴다. 점수 0.8 밑이거나 클립이 없으면 칸을 비운다(적재기가 공개를 막는다).
7. 사이드카를 먼저 쓰고 파일을 임시 이름 → 최종 키로 옮긴다.
8. `load_media_files` 입력 JSONL(`--bundle`)과 보고서(`--report`)를 쓴다.

```bash
G=/Volumes/kang1028/gonghunt-garage
node build-media.mjs \
  --manifest ~/classicmap-archive/manifest.jsonl --only NWWbA5H5pEs,w2xGStX7ppU \
  --originals-dir $G/clipper-cache/originals --clips-dir $G/clipper-cache \
  --out-dir $G/media-build-tmp/out --work-dir $G/media-build-tmp/work \
  --bundle $G/media-build-tmp/media-files.jsonl --report $G/media-build-tmp/report.json
```

- 매니페스트 줄은 `{"vid","source_id","source_duration_ms","clips":[{"clip_id","key","start_ms","end_ms"}]}` 다.
- `--clone` 은 맥미니(APFS)에서만 쓴다. 다른 OS 에서는 복제 없이 리먹스한다.
- 2-pass 는 `nice -n 10`, `--threads 4` 가 기본이다. 맥미니에서 다른 무거운 일이 돌면 하나씩만 돌린다.
- 작업 폴더는 외장 SSD 에 두고 `clipper-cache` 밖에 둔다. 내장 디스크는 꽉 차서 k3s 가 멈춘 적이 있다.
- 맥미니는 ffmpeg·node 가 `/opt/homebrew/bin` 에 있어 비대화형 ssh 에서는 `PATH` 를 넣는다.

### 데우기(`warm-media.mjs`)

Cloudflare 는 파일당 512MB 까지 캐시한다. 공개 전에 한 번 데운다.

```bash
node warm-media.mjs --bundle media-files.jsonl --report warm.json
```

파일마다 공개 주소를 끝까지 GET 해 크기·sha256 을 대조하고, `cf-cache-status` 가 HIT 가 될 때까지 30초 간격으로
되풀이한다. HIT 면 파일 가운데 1바이트 Range 도 HIT 인지 본 뒤 그 줄에 `warmedAt` 을 쓴다(`--out` 이 없으면
같은 파일을 원자 교체). DYNAMIC·BYPASS·헤더 없음은 캐시가 안 되는 응답이라 바로 실패한다. HIT 는 첫 전체 GET 이
끝난 뒤부터 10분(`--timeout-seconds`) 기다리고, 전체 GET 하나는 30분(`--request-timeout-seconds`)까지 둔다.
468MB 를 집 업로드로 처음 받으면 10분 가깝게 걸린다. 같은 파일을 `--only` 로 다시 데워도 되고,
build-media 를 `--only` 로 다시 돌려도 번들의 다른 줄과 같은 키의 `warmedAt` 은 남는다. 동시성은 1 이다. 데운 곳은 이 회선이 붙는 colo(ICN) 뿐이다.

### 운영 반영 순서

1. 클리퍼 이미지를 반영한다(위 「이미지 반영」).
2. 만든 파일을 `media/` 에 넣는다. 사이드카를 먼저, mp4 는 임시 이름으로 복사한 뒤 rename 한다.
3. `load_media_files --input media-files.jsonl`(READY). 먼저 `--dry-run`.
4. `warm-media.mjs` 로 데워 `warmedAt` 을 채운다.
5. 채운 JSONL 로 `load_media_files --publish`.

## 인코딩 프로필과 파일 키

현재 지원하는 인코딩 프로필은 `v1-copy`입니다. Docker 환경에도 버전을 명시합니다.

```yaml
CLIP_ENCODING_PROFILE_VERSION: v1-copy
```

파일 키는 입력과 인코딩 프로필로 결정됩니다.

```text
{videoId}-{startMs}-{durationMs}-{encodingProfileVersion}.mp4
{videoId}-{startMs}-{durationMs}-{encodingProfileVersion}.metadata.json
```

예시는 다음과 같습니다.

```text
abcdefghijk-1335000-40000-v1-copy.mp4
abcdefghijk-1335000-40000-v1-copy.metadata.json
```

사이드카에는 SHA-256, 파일 크기, FFprobe 재생시간, 비디오·오디오 코덱, 검증 시각을 기록합니다. 절대 경로나 Invidious 원본 스트림 URL은 기록하거나 응답하지 않습니다.

### 기존 파일 마이그레이션

기존 파일 키는 프로필이 없습니다.

```text
{videoId}-{startMs}-{durationMs}.mp4
```

`v1-copy` 요청에서 새 파일이 없고 기존 파일이 있으면 다음 순서로 한 번만 마이그레이션합니다.

1. FFprobe로 비디오 스트림과 실제 길이를 검증합니다.
2. SHA-256과 파일 크기를 계산합니다.
3. 새 `v1-copy` 파일 키로 원자 이동합니다.
4. 검증 사이드카를 원자 기록합니다.

검증에 실패한 기존 파일은 제공하지 않고 제거한 뒤 다시 생성합니다. 향후 다른 인코딩 프로필에는 무버전 파일을 자동으로 재사용하지 않습니다.

## 생성 검증

FFmpeg가 임시 파일을 만든 직후 다음 항목을 검증합니다.

- 비디오 스트림 존재
- 실제 재생시간과 요청 구간의 허용 오차
- 최대 600초 제한
- 파일 크기
- SHA-256

검증과 사이드카 기록이 모두 성공한 뒤에만 최종 파일 키로 이동합니다. 검증 실패나 사이드카 기록 실패가 발생하면 임시 파일과 불완전한 최종 자산을 제거합니다.

Range 응답에는 다음 메타데이터가 포함됩니다.

```text
X-ClassicMap-Clip-Storage-Key
X-ClassicMap-Clip-Sha256
X-ClassicMap-Clip-File-Size
X-ClassicMap-Clip-Duration-Ms
X-ClassicMap-Clip-Encoding-Profile
X-ClassicMap-Clip-Asset-Validated-At
```

`Storage-Key`는 저장소 내부 파일명이지만 임의 경로나 절대 경로가 아닙니다.

## 시드 클립 선생성

시드 반영 후 공개하기 전에 JSONL manifest로 클립을 순서대로 생성하고 HTTP Range 응답을 검증합니다.

```jsonl
{"performanceId":101,"videoId":"abcdefghijk","start":358,"end":420,"candidateStatus":"APPROVED","rightsMode":"permission_granted","rightsReviewedAt":"2026-08-05T00:00:00Z","rightsEvidence":"rights-review:CM-101"}
{"performanceId":102,"videoId":"lmnopqrstuv","start":120.5,"end":180.25,"candidateStatus":"APPROVED","rightsMode":"licensed_self_hosted","rightsReviewedAt":"2026-08-05T00:00:00Z","rightsEvidence":"license-contract:CM-102"}
```

`candidateStatus=APPROVED`이면서 `rightsMode`가 `licensed_self_hosted`, `permission_granted`, `public_domain` 중 하나이고 검토 시각과 근거가 있는 행만 실행합니다. `unknown`과 `youtube_embed_only`는 자체 호스팅 선생성 대상이 아닙니다. 기본 동시성은 1입니다. 동일한 `videoId + start + end + encodingProfileVersion`은 한 번만 생성하며 모든 `performanceId`를 검증 보고서에 남깁니다. 같은 `performanceId`가 서로 다른 클립에 중복되면 입력 오류로 처리합니다.

```bash
VIDEO_CLIP_BUILD_TOKEN="$CLIP_BUILD_TOKEN" npm run video-clips:prewarm -- \
  --manifest ./seed-clips.jsonl \
  --base-url http://127.0.0.1:3200 \
  --public-base-url https://kang1027.com/classicmap/clips \
  --encoding-profile-version v1-copy \
  --report ./seed-clips.report.json \
  --bundle ./seed-clips.clip-assets.jsonl
```

중단한 배치는 같은 보고서 경로와 `--resume`으로 이어서 실행합니다. 이전 보고서에 완전한 자산 메타데이터가 있는 성공 항목만 건너뜁니다.

```bash
VIDEO_CLIP_BUILD_TOKEN="$CLIP_BUILD_TOKEN" npm run video-clips:prewarm -- \
  --manifest ./seed-clips.jsonl \
  --base-url http://127.0.0.1:3200 \
  --public-base-url https://kang1027.com/classicmap/clips \
  --encoding-profile-version v1-copy \
  --report ./seed-clips.report.json \
  --bundle ./seed-clips.clip-assets.jsonl \
  --resume
```

각 요청은 생성 전용 Bearer 토큰과 `Range: bytes=0-0`을 사용합니다. 클리퍼는 승인된 내부 요청에서만 자산이 없을 때 MP4와 사이드카를 준비합니다. CLI는 전체 영상을 내려받지 않고 다음 항목을 확인합니다.

- HTTP `206`
- `Accept-Ranges`
- `Content-Range`
- 1바이트 본문
- 저장 키
- SHA-256
- 전체 파일 크기
- FFprobe 재생시간
- 인코딩 프로필
- 서버 자산 검증 시각

보고서의 성공 항목에는 `storageKey`, `sha256`, `fileSize`, `probedDurationMs`, `encodingProfileVersion`, `assetValidatedAt`, `rangeVerifiedAt`이 포함됩니다.

## clip_assets 적재 번들

CLI는 완료된 보고서와 함께 백엔드 `clip_assets` 적재용 JSONL을 원자 기록합니다. 행은 `performanceId`, `storageKey` 순서로 결정적으로 정렬됩니다. `publicUrl`에는 `--public-base-url`과 인코딩 프로필 쿼리로 만든 결정적 클립 URL이 들어갑니다. 공개 기본 주소는 외부에서 접근 가능한 HTTPS URL이어야 하며 `localhost`와 loopback 주소는 거부합니다. 선생성 요청을 내부 주소로 보내더라도 공개 URL은 별도로 안전하게 지정할 수 있습니다.

<!-- prettier-ignore -->
```jsonl
{"assetValidatedAt":"2026-08-05T00:00:00.000Z","encodingProfileVersion":"v1-copy","fileSize":1024,"performanceId":101,"probedDurationMs":62000,"publicUrl":"https://kang1027.com/classicmap/clips/abcdefghijk?end=420&profile=v1-copy&start=358","rangeVerifiedAt":"2026-08-05T00:01:00.000Z","sha256":"...","storageKey":"abcdefghijk-358000-62000-v1-copy.mp4"}
```

재개용 중간 체크포인트에는 보고서만 기록합니다. 완료 전이거나 실패 또는 입력 오류가 하나라도 있으면 이전 `bundlePath`도 제거합니다. 다음 조건을 모두 만족한 경우에만 최종 번들을 원자 기록합니다.

```text
counts.failed = 0
counts.invalid = 0
completedAt != null
```

백엔드는 번들 적재와 `clip_assets.status = READY` 전환을 한 트랜잭션 경계에서 처리해야 합니다. READY가 아닌 performance는 사용자 화면에 공개하지 않습니다.
