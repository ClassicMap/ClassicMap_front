import type { NameSidecar } from '@/lib/i18n';
import type { PieceGenre } from '@/lib/design/genre-palette';
// ============================================
// Database Models (데이터베이스 스키마와 동일)
// ============================================

export interface Composer {
  id: number;
  name: string;
  fullName: string;
  englishName: string;
  /** 이름·설명의 한국어·영어. `name`·`bio`·`style`·`influence` 는 지금 언어로 고른 값이라, 관리자 폼은 여기 한국어 원문을 고친다 */
  names?: NameSidecar;
  period: '중세' | '르네상스' | '바로크' | '고전주의' | '낭만주의' | '근현대';
  birthYear: number;
  deathYear: number | null;
  nationality: string;
  /** 국적 코드(ISO 3166-1 alpha-2), 대표 국적이 첫째. 옛 응답·저장된 캐시에는 없을 수 있다 */
  nationalities?: string[];
  tier?: 'S' | 'A' | 'B' | 'C';
  avatarUrl?: string;
  coverImageUrl?: string;
  bio?: string;
  style?: string;
  influence?: string;
  pieceCount?: number;
  /** 화면 머리 배너용 가로 그림. 상세 응답에 공개된 배너가 있을 때만 온다 */
  banner?: ArtistBanner | null;
  /** 얼굴 그림(avatarUrl)의 출처. 상세 응답에 공개된 기록이 있을 때만 온다 */
  avatarCredit?: ImageCredit | null;
  /** 허락받은 평론·해설 인용. 상세 응답에만 온다 */
  quotes?: CriticQuote[];
  createdAt?: Date;
  updatedAt?: Date;
}

/** 조성. tonic 은 「C」「F#」「Bb」처럼 영문 음이름에 #·b 를 붙인 꼴이다 */
export interface Tonality {
  tonic: string;
  mode: 'major' | 'minor';
}

/** 박자. symbol 이 있으면 숫자 대신 C(common)·₵(cut) 기호로 적는다 */
export interface Meter {
  beats: number;
  unit: number;
  symbol: 'common' | 'cut' | null;
}

export interface Piece {
  id: number;
  composerId: number;
  title: string;
  titleEn?: string;
  type: 'album' | 'song';
  description?: string;
  opusNumber?: string;
  /** 작품 목록 체계와 번호(Op.·K.·BWV·B. …). 없으면 opusNumber 를 쓴다 */
  catalogueSystem?: string | null;
  catalogueNumber?: string | null;
  compositionYear?: number;
  difficultyLevel?: number;
  durationMinutes?: number;
  spotifyUrl?: string;
  appleMusicUrl?: string;
  youtubeMusicUrl?: string;
  /** 묶음 안 곡 수. 0이면 낱곡이다 */
  partCount?: number;
  /** 묶음 안 곡의 단위. movement 면 악장, work·null 이면 곡으로 센다 */
  partKind?: PiecePartKind | null;
  /** 장르 7종. 못 정한 작품은 null 이고 작곡가 화면에서 '기타'로 묶는다 */
  genre?: PieceGenre | null;
  /** 갈래 안 형식 키(nocturne·string_quartet 등). 이름은 작곡가 catalog 응답에 있다 */
  formKey?: string | null;
  /** 대표곡 표시. 목록 순서는 그대로 두고 표시만 한다 */
  notable?: boolean;
  /** 작품 조성. 출처가 없거나 조가 하나로 안 정해지면 null */
  tonality?: Tonality | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/** 작곡가 작품 목록 한 줄. 세트 안 대표 곡 번호와 검색에 걸린 세트 안 곡이 붙는다 */
export interface ComposerPiece extends Piece {
  notableParts: number[];
  matchedPart: { sequenceNumber: number; name: string } | null;
}

/** 작곡가 작품 목록 정렬. listening 은 손본 작품 먼저(기존 기본값), relevance 는 검색 관련도 */
export type ComposerPieceSort = 'listening' | 'catalogue' | 'year' | 'notable' | 'relevance';

/** 작곡가 작품 목록 거르기. genre 'other' 는 장르를 못 정한 작품이다 */
export interface ComposerPieceFilter {
  genre?: PieceGenre | 'other';
  form?: string;
  sort?: ComposerPieceSort;
  q?: string;
  notable?: boolean;
  /** 생애 시기 순서(1부터). 'unknown' 은 연도가 없거나 어느 시기에도 들지 않는 작품('시기 미상') */
  period?: number | 'unknown';
}

export interface ComposerCatalogForm {
  formKey: string;
  name: string;
  count: number;
  notableCount: number;
}

export interface ComposerCatalogGenre {
  /** null 은 장르를 못 정한 작품('기타') */
  genre: PieceGenre | null;
  count: number;
  notableCount: number;
  forms: ComposerCatalogForm[];
}

/** 작곡가 작품의 갈래·형식별 개수와 「처음 듣는다면」. 작품이 많은 갈래부터, '기타'는 맨 뒤다 */
export interface ComposerCatalog {
  total: number;
  notableTotal: number;
  genres: ComposerCatalogGenre[];
  /** 「처음 듣는다면」: 사람이 고른 작품을 순서대로 최대 10곡. 검색어로 센 응답이나 고른 곡이 없으면 빈 목록 */
  highlights: ComposerHighlight[];
  /** 생애 시기(순서대로). 시기를 둔 작곡가만 있고, 없으면 빈 목록이라 「시기별」 보기를 그리지 않는다 */
  periods: ComposerLifePeriod[];
  /** 연도가 없거나 어느 시기에도 들지 않는 작품 수('시기 미상') */
  unknownPeriodCount: number;
}

/** 작곡가 생애 시기 하나. 작품은 작곡 연도가 startYear~endYear(양 끝 포함)에 들면 이 시기다 */
export interface ComposerLifePeriod {
  ordinal: number;
  startYear: number;
  endYear: number;
  /** 화면 언어로 고른 이름 */
  name: string;
  /** 화면 언어로 고른 사실 한 줄 */
  summary: string;
  count: number;
  notableCount: number;
}

/** 「처음 듣는다면」 대표 곡(세트 안 최상위 곡) */
export interface ComposerHighlightPart {
  sequenceNumber: number;
  /** 화면 언어로 고른 곡 이름 */
  name: string;
}

/** 「처음 듣는다면」 한 곡. 작곡가 작품 목록 한 줄(최상위 작품)을 가리킨다 */
export interface ComposerHighlight {
  pieceId: number;
  /** 화면 언어로 고른 제목 */
  title: string;
  genre: PieceGenre | null;
  partKind: PiecePartKind | null;
  /** 세트면 대표 곡. 없으면 null */
  part: ComposerHighlightPart | null;
  /** 비교 화면으로 열 작품(작품 자체나 대표 곡으로 이어진 작품). 비교할 수 없으면 null */
  comparePieceId: number | null;
  /** 화면 언어로 고른 한 줄 이유. 근거가 없어 비워 둔 곡은 null */
  reason: string | null;
}

export type PiecePartKind = 'movement' | 'work';

/** 묶음 곡이 가리키는 낱곡 작품. 그 작품으로 비교 듣기·스트리밍을 연다 */
export interface PiecePartLinkedPiece {
  id: number;
  title: string;
  comparable: boolean;
  spotifyUrl: string | null;
  appleMusicUrl: string | null;
}

/** 묶음 작품 안의 곡. parentPartId 로 한 단계 아래 곡을 묶는다 */
export interface PiecePart {
  id: number;
  parentPartId: number | null;
  sequenceNumber: number;
  movementNumber: string | null;
  name: string;
  nameKo: string | null;
  nameEn: string | null;
  linkedPiece: PiecePartLinkedPiece | null;
  /** 세트 안 대표 곡 */
  notable: boolean;
  /** 이 곡의 Apple Music 트랙 링크. 이어진 작품이 있으면 그 작품 링크를 쓴다 */
  appleMusicUrl: string | null;
  /** 이 곡의 Spotify 트랙 링크. 쓰는 법은 appleMusicUrl 과 같다 */
  spotifyUrl: string | null;
  /** 이 악장의 조성·박자. 모르면 null */
  tonality: Tonality | null;
  meter: Meter | null;
}

export interface ComposerMajorPiece {
  id: number;
  composerId: number;
  pieceId: number;
  displayOrder: number;
  createdAt?: Date;
}

export interface ArtistAward {
  id: number;
  artistId: number;
  year: string;
  /** 화면 언어로 고른 상 이름 */
  awardName: string;
  /** 응답의 한국어 상 이름. 같은 상을 묶는 열쇠로 쓴다 */
  awardNameKo?: string;
  awardType?: string;
  organization?: string;
  /** 응답의 한국어 부문 */
  category?: string;
  /**
   * 영어 부문. 영어판에서 category 대신 쓴다.
   * null 은 응답에 칸은 있으나 영어 부문이 없다는 뜻(영어판은 부문을 숨긴다), undefined 는 칸이 없는 옛 응답
   */
  categoryEn?: string | null;
  ranking?: string;
  source?: string;
  notes?: string;
  /** 수상을 확인한 출처 페이지(http·https 만) */
  evidenceUrl?: string;
  /** 출처를 확인한 날(YYYY-MM-DD) */
  verifiedAt?: string;
  displayOrder: number;
}

export interface Artist {
  id: number;
  name: string;
  englishName: string;
  /** 이름·설명의 한국어·영어. `name`·`bio`·`style` 은 지금 언어로 고른 값이라, 두 언어를 함께 담아 둘 때(대기열 목록 이름)와 관리자 폼이 한국어 원문을 고칠 때 쓴다 */
  names?: NameSidecar;
  category: string;
  tier: 'S' | 'A' | 'B' | 'Rising';
  rating: number;
  imageUrl?: string;
  coverImageUrl?: string;
  birthYear?: string;
  nationality: string;
  /** 국적 코드(ISO 3166-1 alpha-2), 대표 국적이 첫째. 옛 응답·저장된 캐시에는 없을 수 있다 */
  nationalities?: string[];
  bio?: string;
  style?: string;
  awards?: ArtistAward[];
  concertCount: number;
  albumCount: number;
  /** 관리자 API에서 입력받는 활동 국가 수. 조회 응답에는 포함되지 않는다. */
  countryCount?: number;
  topAwardId?: number;
  /** 지금 사진의 출처. 공개된 출처 기록이 있을 때만 온다 */
  imageCredit?: ImageCredit | null;
  /** 화면 머리 배너용 가로 사진. 공개된 배너가 있을 때만 온다 */
  banner?: ArtistBanner | null;
  /** 허락받은 평론 인용(음반 평). 상세 응답에만 온다 */
  quotes?: CriticQuote[];
  /** 소개 글(bio)의 근거 문서. 지금 글에 남긴 출처만 오고, 상세 응답에만 온다 */
  bioSources?: BioSource[];
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * 저자에게 허락받은 평론·해설 글의 짧은 인용. 원문 그대로이고 저자 표기·원문 주소를 늘 함께 보인다.
 * 허락이 원문 언어 인용에 대한 것이라 화면은 locale 이 같을 때만 보인다
 */
export interface CriticQuote {
  id: number;
  targetType: 'piece' | 'sector' | 'composer' | 'artist';
  targetId: number;
  /** 연주자 인용이 가리키는 작품이 비교 곡이면 그 작품 id */
  pieceId: number | null;
  /** 연주자 인용의 작품 이름(원문 표기) */
  workTitle: string | null;
  /** 연주자 인용의 음반 표기(원문 그대로) */
  recordingLabel: string | null;
  text: string;
  locale: string;
  /** 저자가 정한 표기 그대로 */
  authorCredit: string;
  sourceName: string;
  sourceTitle: string;
  sourceUrl: string;
}

/** 아티스트 화면 머리 배너: 가로 사진, 얼굴 초점(CSS object-position), 출처 */
export interface ArtistBanner {
  url: string;
  focalPoint?: string;
  credit: ImageCredit;
}

/** 소개 글 출처. 위키백과 글로 쓴 소개는 라이선스(CC BY-SA)에 따라 문서를 밝힌다 */
export interface BioSource {
  sourceName: string;
  /** 근거 문서 언어(ISO 639-1) */
  language: string;
  title: string;
  url: string;
  /** 소개를 쓸 때 본 판의 고정 주소 */
  revisionUrl?: string;
  license: string;
  licenseUrl: string;
}

/** 사진 출처. 위키미디어 사진은 작가·라이선스, 보도용 사진은 출처 이름이다 */
export interface ImageCredit {
  creditLine?: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  sourceUrl: string;
}

export interface Recording {
  id: number;
  artistId: number;
  title: string;
  year: string;
  releaseDate?: string;
  label?: string;
  coverUrl?: string;
  upc?: string;
  appleMusicId?: string;
  trackCount?: number;
  isSingle?: boolean;
  isCompilation?: boolean;
  genreNames?: string;
  copyright?: string;
  editorialNotes?: string;
  artworkWidth?: number;
  artworkHeight?: number;
  spotifyUrl?: string;
  appleMusicUrl?: string;
  youtubeMusicUrl?: string;
  externalUrl?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PerformanceSector {
  id: number;
  pieceId: number;
  sectorName: string;
  description?: string;
  displayOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PerformanceSectorWithCount extends PerformanceSector {
  performanceCount: number;
}

export interface Performance {
  id: number;
  sectorId: number;
  pieceId: number; // 하위 호환성
  artistId: number;
  videoPlatform: 'youtube' | 'vimeo' | 'other';
  videoId: string;
  startTime: number;
  endTime: number;
  characteristic?: string;
  viewCount: number;
  rating: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ClipStatus = 'pending' | 'queued' | 'generating' | 'ready' | 'failed' | 'retired';

export type PerformanceCreditRole =
  | 'soloist'
  | 'conductor'
  | 'orchestra'
  | 'ensemble'
  | 'accompanist'
  | 'vocalist'
  | 'other';

export interface PerformanceCredit {
  artistId: number;
  artistName: string;
  /** 연주자 사진. 서버가 크레딧에 싣는다(없으면 null) */
  imageUrl: string | null;
  role: PerformanceCreditRole;
  isPrimary: boolean;
  displayOrder: number;
  /** 이름 칸의 한국어·영어(relocalize 로 다시 고른다) */
  names?: NameSidecar;
}

export interface ComparisonPerformance {
  id: number;
  sourceId: number;
  sectorId: number;
  pieceId: number;
  pieceTitle: string;
  composerId: number;
  composerName: string;
  sectorName: string;
  startMs: number;
  endMs: number;
  clipStatus: ClipStatus;
  clipUrl?: string;
  videoId?: string;
  /**
   * `videoId` 영상 안에서 구간이 시작·끝나는 시각. 여러 트랙을 이어 붙인 원본은 `startMs` 가 이은
   * 파일 시각이라 YouTube 영상 시각과 다르다. 없으면(옛 서버) `startMs`·`endMs` 를 쓴다
   */
  videoStartMs?: number;
  videoEndMs?: number;
  credits: PerformanceCredit[];
  /** 확정된 연주 노트. 없으면 null */
  note: PerformanceListeningNote | null;
  /** 지금 클립의 음량 곡선. 없으면 null */
  loudness: LoudnessProfile | null;
  /** 같은 구간 기준 연주에 맞춘 정렬 지도. 없거나 덜 맞으면 null(같은 지점은 비율로 맞춘다) */
  alignment: ClipAlignment | null;
  /**
   * 원본 파일로 작품 전체를 틀 수 있으면 그 파일과 범위. 아직 없거나 모양이 틀리면 null(클립으로 튼다).
   * 쓸지는 `fullMedia` 원격 스위치(lib/player/full-media-mode.ts)가 정한다
   */
  media: PerformanceMedia | null;
  /** 이름 칸의 한국어·영어(relocalize 로 다시 고른다) */
  names?: NameSidecar;
}

/**
 * 연주자 화면의 비교 구간 요약(`/artists/<id>/comparison-summary`). `ComparisonPerformance` 와 같은 구간을
 * 재생 목록·작품 카드·이어 듣기에 쓰는 칸만 담는다. 클립이 준비된 구간만 온다. 크레딧·원본 파일은 재생할 때
 * 구간 단위로 받는다
 */
export interface ArtistComparisonItem {
  id: number;
  sectorId: number;
  pieceId: number;
  pieceTitle: string;
  composerId: number;
  composerName: string;
  sectorName: string;
  startMs: number;
  endMs: number;
  videoId?: string;
  names?: NameSidecar;
}

export interface ArtistComparisonPage {
  items: ArtistComparisonItem[];
  nextCursor: string | null;
}

/** 원본 좌표의 범위(ms) */
export interface MediaRange {
  startMs: number;
  endMs: number;
}

/** 원본을 담은 파일 하나. 파일 안 시각 = 원본 시각 − `sourceStartMs` */
export interface MediaFile {
  url: string;
  sourceStartMs: number;
  sourceEndMs: number;
  /** 파일 크기. 모르면 null */
  sizeBytes: number | null;
}

/** 악장 경계를 얼마나 믿을 수 있는지 */
export type MediaPartConfidence = 'high' | 'medium' | 'low';

/** 작품의 최상위 악장 한 줄. `number`·`label` 은 DB 원문(「IV」, 「Allegro」)이고 「4악장」 표기는 `ordinal` 로 만든다 */
export interface MediaPartInfo {
  partId: number;
  /** 작품의 최상위 악장 중 몇 번째인지(1부터). 모르면 null */
  ordinal: number | null;
  number: string | null;
  label: string | null;
  labelEn: string | null;
  /**
   * 비교 구간에만: 구간이 실제로 걸린 악장(하위 악장일 수 있다). 오선 조·박자를 이 악장 값으로 찾는다.
   * 최상위 악장에 걸린 구간이면 `partId` 와 같고, 옛 서버면 없다
   */
  notationPartId?: number;
}

/** 이 원본에서 그 악장이 차지하는 범위 */
export interface MediaPart extends MediaPartInfo, MediaRange {
  /** 앞 악장에서 쉼 없이 들어온다(경계를 「대략」으로 그린다) */
  attaccaIn: boolean;
  /** 모르는 값이면 null */
  confidence: MediaPartConfidence | null;
}

/** 원본 파일 재생 정보. 시각은 모두 원본 좌표 */
export interface PerformanceMedia {
  /** 인코딩 프로필(예: `v2-fs720`) */
  profile: string;
  /** 원본 시각 순서. `work` 를 빈틈없이 덮는다 */
  files: MediaFile[];
  /** 하이라이트 띠. 지금은 연주의 `startMs`·`endMs` 와 같다 */
  highlight: MediaRange;
  /** 이 원본에서 이어 들을 수 있는 작품 범위 */
  work: MediaRange;
  /** 띠가 든 악장. 단악장이거나 모르면 null */
  part: MediaPart | null;
  /** 이 원본의 악장들(시작 순). 하나라도 모양이 틀리면 빈 목록 */
  parts: MediaPart[];
  /** 원본 파일의 음량 곡선. 없거나 모양이 틀리면 null(띠 곡선만 그린다) */
  loudness: MediaLoudness | null;
}

/**
 * 원본 파일 음량 곡선. `startMs` 는 `curveRelDb[0]` 의 원본 좌표 ms, 그 뒤로 `stepMs` 간격이다.
 * 파일 전체에서 가장 센 곳이 0dB 다
 */
export interface MediaLoudness {
  stepMs: number;
  startMs: number;
  curveRelDb: number[];
}

/**
 * 전곡 악장 정렬 지도의 줄지 않는 조각. `positionsMs[i]` 는 기준 원본 `referenceStartMs + i * stepMs` 와
 * 같은 지점인 이 원본 시각(ms)이다. 기준에만 있는 반복이 있으면 조각이 둘 이상이고 둘째 조각 첫 점이 뒤로 뛴다
 */
export interface MediaAlignmentRun {
  referenceStartMs: number;
  positionsMs: number[];
}

/** 지도를 믿지 않는 기준 구간(기준 원본 ms). 이 안에서는 악장 안 비율로 맞춘다 */
export interface MediaAlignmentGap {
  referenceStartMs: number;
  referenceEndMs: number;
}

/** 기준이 아닌 원본 하나의 지도 */
export interface MediaAlignmentSource {
  sourceId: number;
  runs: MediaAlignmentRun[];
  invalid: MediaAlignmentGap[];
}

/** 악장 하나의 지도. 기준 원본 자신은 `sources` 에 없다(그대로다) */
export interface MediaAlignmentPart {
  partId: number;
  referenceSourceId: number;
  referenceStartMs: number;
  referenceEndMs: number;
  sources: MediaAlignmentSource[];
}

/** 작품의 전곡 악장 정렬 지도(`GET /pieces/{id}/media-alignments`). 지도가 없으면 `parts` 가 빈 목록 */
export interface MediaAlignmentSet {
  pieceId: number;
  stepMs: number;
  parts: MediaAlignmentPart[];
  /**
   * 악장이 없는 단악장 곡의 작품(WORK) 단위 지도. `partId` 는 `WORK_PART_ID`(0)다. 없으면 없다(옛 서버도)
   */
  work?: MediaAlignmentPart | null;
}

/** 원본 좌표의 들을 곳. 띠 밖이어도 원본 파일로 들을 수 있으면 온다 */
export interface FileMoment {
  atMs: number;
  label: string;
}

export interface FeaturedPairFileMoment extends FileMoment {
  performanceId: number;
}

/**
 * 정렬 지도. 기준 연주의 `stepMs` 마다 이 연주의 같은 지점(클립 안 ms)이다.
 * 두 연주가 같은 기준을 가리키면 기준을 거쳐 서로의 같은 마디를 찾는다.
 */
export interface ClipAlignment {
  referencePerformanceId: number;
  stepMs: number;
  positionsMs: number[];
}

/**
 * 음량 곡선. EBU R128 단기 음량을 `stepMs` 간격으로 잰, 가장 센 곳을 0dB 로 둔 상대값이다.
 * 녹음마다 전체 레벨이 달라 연주끼리 세기를 견주는 데는 쓰지 않는다.
 */
export interface LoudnessProfile {
  stepMs: number;
  curveRelDb: number[];
  /** 처음 5초 평균 */
  startRelDb: number;
  /** 가장 센 곳의 클립 안 시점과 진행률 */
  peakMs: number;
  peakRatio: number;
  /** 곡선 폭(90분위 - 10분위). 2 미만이면 평평해서 근거로 쓰지 않는다 */
  rangeDb: number;
}

/** 들을 곳. `offsetMs` 는 클립 처음부터 잰 시점이다 */
export interface ListeningMoment {
  offsetMs: number;
  label: string;
}

/** 연주 노트: 이 연주를 부르는 제목, 두세 문장, 들을 곳, 사실 태그 */
export interface PerformanceListeningNote {
  headline: string;
  body: string;
  /** 클립(띠) 기준 들을 곳 */
  moments: ListeningMoment[];
  /** 원본 좌표 들을 곳. 이 연주로 들을 수 있는 범위(`media` 가 있으면 작품 범위, 없으면 띠) 안의 것만 */
  fileMoments: FileMoment[];
  facts: string[];
}

export interface FeaturedPairMoment extends ListeningMoment {
  performanceId: number;
}

/** 구간의 추천 비교 한 쌍. 두 연주 모두 이 구간의 공개 연주다 */
export interface FeaturedPair {
  performanceIds: [number, number];
  title: string;
  note: string;
  moments: FeaturedPairMoment[];
  /**
   * 원본 좌표 들을 곳. 구간 응답에는 연주의 띠·`media` 가 없어 거르지 않은 채다.
   * 연주와 함께 `pairFileMomentsFor`(lib/api/comparison-media.ts)로 걸러 쓴다
   */
  fileMoments: FeaturedPairFileMoment[];
}

/** `/pieces/{id}/comparison-sectors`: 공개 기준(연주자 3명 이상)을 통과한 섹터 */
export interface ComparisonSector {
  id: number;
  pieceId: number;
  sectorName: string;
  sectorNameEn: string | null;
  /**
   * 구간의 갈래. WHOLE_WORK · MOVEMENT · EXCERPT 는 같은 대목의 다른 해석을 견주고,
   * ARRANGEMENTS 는 편성이 서로 다른 편곡을 나란히 듣는다.
   */
  sectorType: string | null;
  /** 구간 안내. 이 대목에서 무엇을 들을지 적은 큐레이션 문장 */
  description: string | null;
  displayOrder: number | null;
  measureStart: string | null;
  measureEnd: string | null;
  readyPerformanceCount: number;
  primaryArtistCount: number;
  /** 확정된 추천 비교. 없으면 null */
  featuredPair: FeaturedPair | null;
  /** 구간이 걸린 최상위 악장(화면이 구간을 악장별로 묶는다). 없거나 모양이 틀리면 null */
  part: MediaPartInfo | null;
  /** 이름 칸의 한국어·영어(relocalize 로 다시 고른다) */
  names?: NameSidecar;
}

export interface ComparisonPiecePerformer {
  artistId: number;
  artistName: string;
  imageUrl: string | null;
  /** 이름 칸의 한국어·영어(relocalize 로 다시 고른다) */
  names?: NameSidecar;
}

/** `/comparison-pieces`: 공개 섹터가 하나 이상 있는 작품 */
export interface ComparisonPiece {
  pieceId: number;
  pieceTitle: string;
  opusNumber: string | null;
  composerId: number;
  composerName: string;
  composerAvatarUrl: string | null;
  sectorCount: number;
  performerCount: number;
  performers: ComparisonPiecePerformer[];
  /** 장르 7종. 서버가 아직 분류하지 않은 작품은 null */
  genre?: PieceGenre | null;
  /** 카드 그림으로 쓸 대표 연주 영상(YouTube id). 썸네일 가운데가 대개 음반 표지다 */
  coverVideoId?: string | null;
  /** 작품 조성. 오선 머리 조표에 쓴다. 모르면 null */
  tonality?: Tonality | null;
  /** 이름 칸의 한국어·영어(relocalize 로 다시 고른다) */
  names?: NameSidecar;
}

/** `/comparison-genres`: 장르마다 공개 비교 작품 수와 대표 작곡가 초상(겹치지 않게 최대 3명) */
export interface ComparisonGenreSummary {
  genre: PieceGenre;
  pieceCount: number;
  portraits: { composerId: number; avatarUrl: string }[];
}

export interface ComparisonPerformancePage {
  items: ComparisonPerformance[];
  nextCursor: string | null;
}

// ============================================
// DTOs (Data Transfer Objects - API 응답용)
// ============================================

export interface ComposerDTO {
  id: number;
  name: string;
  fullName: string;
  englishName: string;
  period: string;
  birthYear: number;
  deathYear: number | null;
  nationality: string;
  imageUrl?: string;
  avatarUrl?: string;
  coverImageUrl?: string;
  bio?: string;
  style?: string;
  influence?: string;
  majorPieces?: PieceDTO[];
}

export interface PieceDTO {
  id: number;
  composerId: number;
  title: string;
  titleEn?: string;
  type: 'album' | 'song';
  description?: string;
  opusNumber?: string;
  compositionYear?: number;
  performances?: PerformanceDTO[];
}

export interface PerformanceDTO {
  id: number;
  sectorId: number;
  pieceId: number; // 하위 호환성
  artist: ArtistDTO;
  videoPlatform: string;
  videoId: string;
  startTime: number;
  endTime: number;
  characteristic?: string;
  rating: number;
}

export interface ArtistDTO {
  id: number;
  name: string;
  englishName: string;
  category: string;
  tier: string;
  rating: number;
  imageUrl?: string;
  nationality: string;
}

// ============================================
// View Models (화면 표시용)
// ============================================

export interface ComposerWithPieces extends Composer {
  majorPieces: Piece[]; // 작곡가의 모든 작품 목록
}

/** `/pieces/search` 결과. 목록에 작곡가 이름을 함께 보여주려고 서버가 싣는다. */
export interface PieceSearchResult extends Piece {
  composerName: string;
  composerAvatarUrl: string | null;
}

export interface PieceWithPerformances extends Piece {
  composer: Composer;
  /**
   * 백엔드는 연주 목록에 artistId만 담아 보낸다.
   * 아티스트 정보가 필요하면 호출 측에서 별도로 조회해 PerformanceWithArtist로 채운다.
   */
  performances: Performance[];
}

export interface PerformanceWithArtist extends Performance {
  artist: Artist;
}

// ============================================
// 시대별 정보
// ============================================

export interface Period {
  id: string;
  name: string;
  period: string;
  startYear: number;
  endYear: number;
  color: string;
  description: string;
  characteristics: string[];
  keyComposers: string[];
}

// ============================================
// 공연장
// ============================================

export interface Venue {
  id: number;
  name: string;
  address?: string;
  city?: string;
  country?: string;
  capacity?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// 공연
// ============================================

export interface ConcertArtist {
  id: number;
  concertId: number;
  artistId: number;
  artistName: string;
  role?: string;
}

export interface BoxofficeRanking {
  id: number;
  ranking: number;
  genreName?: string;
  areaName?: string;
  seatScale?: string;
  performanceCount?: number;
}

export interface TicketVendor {
  id: number;
  concertId: number;
  vendorName?: string;
  vendorUrl: string;
  displayOrder: number;
}

export interface ConcertImage {
  id: number;
  concertId: number;
  imageUrl: string;
  imageType: string; // 'introduction', 'poster', 'other'
  displayOrder: number;
}

export interface Concert {
  id: number;
  title: string;
  composerInfo?: string;
  venueId: number;
  startDate: string;
  endDate?: string;
  concertTime?: string;
  priceInfo?: string;
  posterUrl?: string;
  program?: string;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  rating?: number;
  ratingCount?: number;
  artists?: ConcertArtist[];
  facilityName?: string;
  area?: string;
  genre?: string;
  boxofficeRanking?: BoxofficeRanking;
  ticketVendors?: TicketVendor[];
  // Concert detail information
  synopsis?: string;
  runtime?: string;
  ageRestriction?: string;
  cast?: string;
  crew?: string;
  performanceSchedule?: string;
  productionCompany?: string;
  productionCompanyHost?: string;
  images?: ConcertImage[];
  // Metadata
  kopisId?: string;
  dataSource?: string;
  isOpenRun?: boolean;
  isVisit?: boolean;
  isChild?: boolean;
  isDaehakro?: boolean;
  isFestival?: boolean;
  /**
   * 편성 코드(쉼표 구분). 분류 못 하면 null.
   * 배포 전 백엔드는 이 필드를 보내지 않는다(undefined). 그때는 제목으로 나눈다.
   */
  instrumentation?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// 취향과 홈 추천 (백엔드 /me/taste, /recommendations)
// ============================================

/** 클래식을 얼마나 듣는지. player 는 직접 연주한다 */
export type ListeningLevel = 'new' | 'some' | 'often' | 'player';
/** 온보딩 '어떤 소리에 끌려요' 답 */
export type TasteSound = 'piano' | 'orchestra' | 'strings' | 'voice' | 'ensemble';
/** 직접 연주하는 악기 */
export type PlayerInstrument = 'piano' | 'strings' | 'winds' | 'voice' | 'other';
export type OnboardingStatus = 'completed' | 'skipped';

/** 온보딩·설정에서 고르는 답 */
export interface TasteAnswers {
  listeningLevel: ListeningLevel | null;
  sounds: TasteSound[];
  instrument: PlayerInstrument | null;
  favoritePeriods: string[];
  seedPieceIds: number[];
}

export interface TasteProfile extends TasteAnswers {
  onboarding: { status: OnboardingStatus | null; version: number | null };
  historyEnabled: boolean;
}

/** 온보딩 '아는 곡' 카드 */
export interface OnboardingPiece {
  pieceId: number;
  pieceTitle: string;
  composerId: number;
  composerName: string;
  composerAvatarUrl: string | null;
  leadSound: string;
}

/** 추천 작품 한 장. 비교 카탈로그 카드에 처음 열 구간과 추천 이유를 더했다 */
export interface RecommendedPiece extends ComparisonPiece {
  sectorId: number | null;
  sectorName: string | null;
  reasons: string[];
  /** 추천 이유의 한국어·영어 */
  reasonsByLocale?: { ko: string[]; en: string[] };
}

export type RecommendationShelfKey = 'taste' | 'known' | 'starter';

export interface RecommendationShelf {
  key: RecommendationShelfKey;
  items: RecommendedPiece[];
}

export interface HomeRecommendations {
  /** 답·담아 둔 것·기록 중 하나라도 있으면 true */
  personalized: boolean;
  today: RecommendedPiece | null;
  shelves: RecommendationShelf[];
}

export type ListeningEventKind = 'open' | 'finish' | 'skip' | 'not_interested';

export interface ListeningEvent {
  pieceId: number;
  sectorId?: number | null;
  performanceId?: number | null;
  kind: ListeningEventKind;
}

// 영화 속 클래식 -----------------------------------------------------------

/** MOVIE 실사 영화 · SERIES 드라마·실사 시리즈 · ANIME 애니 영화·시리즈·단편 */
export type ScreenTitleKind = 'MOVIE' | 'SERIES' | 'ANIME';
/** SCORE 배경음악 · SOURCE 화면 속 음악 · PERFORMED 인물이 연주 · TITLES 오프닝·엔딩 */
export type ScreenCueUsage = 'SCORE' | 'SOURCE' | 'PERFORMED' | 'TITLES';

export interface ScreenTitleSummary {
  id: number;
  slug: string;
  kind: ScreenTitleKind;
  titleKo: string;
  titleOriginal: string | null;
  releaseYear: number | null;
  countryCode: string | null;
  creditLine: string | null;
  /** TMDB 포스터 파일 경로. 주소는 tmdbImageUrl 로 만든다. 포스터가 없는 작품은 서버가 목록에서 뺀다 */
  posterPath: string | null;
  cueCount: number;
}

export interface ScreenTitlePage {
  items: ScreenTitleSummary[];
  hasMore: boolean;
}

/**
 * 공식 클립이 장면과 맞는 정도. scene 은 그 곡이 나오는 장면을 그대로 담은 권리자 클립이라 곡 줄 안에서 재생한다.
 * related 는 리뷰·비하인드·모음이거나 확인하지 못한 영상이라 화면에서 쓰지 않는다
 */
export type ScreenClipMatch = 'scene' | 'related';

export interface ScreenOfficialClip {
  videoId: string;
  /** 재생을 시작할 초. 모음 영상이면 그 장면이 나오는 곳 */
  startSec: number;
  channel: string;
  title: string;
  match: ScreenClipMatch;
}

export interface ScreenCueEvidence {
  grade: '1' | '2';
  kind: string;
  url: string;
  note: string;
}

export interface ScreenStreamingLinks {
  appleMusicUrl: string | null;
  spotifyUrl: string | null;
  youtubeMusicUrl: string | null;
}

/**
 * 큐의 곡을 들을 길. sector 는 영화에 나온 대목과 같은 비교 구간, piece 는 같은 곡의 다른 구간,
 * external 은 스트리밍 링크만, none 은 들을 곳이 없다.
 */
export type ScreenCueListen =
  | { kind: 'sector'; sectorId: number; readyPerformanceCount: number }
  | { kind: 'piece' }
  | { kind: 'external'; links: ScreenStreamingLinks }
  | { kind: 'none' };

export interface ScreenCue {
  id: number;
  order: number;
  episodeLabel: string | null;
  composerId: number | null;
  composerName: string;
  pieceId: number | null;
  workTitle: string;
  partLabel: string | null;
  /** 쓰임을 모르면 null 이고 쓰임 라벨을 숨긴다 */
  usage: ScreenCueUsage | null;
  arranged: boolean;
  approxAtSec: number | null;
  /** 그 곡이 나오는 장면. 모르면 null 이고 곡만 보인다 */
  sceneNote: string | null;
  spoiler: boolean;
  officialClip: ScreenOfficialClip | null;
  evidence: ScreenCueEvidence[];
  listen: ScreenCueListen;
}

export interface ScreenTitleDetail extends ScreenTitleSummary {
  cues: ScreenCue[];
}

/** 비교 화면 '이 곡이 나온 작품' 띠 한 칸 */
export interface PieceScreenCue {
  cueId: number;
  titleId: number;
  titleKo: string;
  kind: ScreenTitleKind;
  releaseYear: number | null;
  posterPath: string | null;
  partLabel: string | null;
  episodeLabel: string | null;
  /** 영화에 나온 대목과 같은 비교 구간. 다른 대목이면 null */
  sectorId: number | null;
  /** 쓰임을 모르면 null 이고 쓰임 라벨을 숨긴다 */
  usage: ScreenCueUsage | null;
}

/** '곡으로 찾기' 한 줄. 영화에 나온 곡과 그 곡이 나온 작품들 */
export interface ScreenWork {
  composerId: number | null;
  composerName: string;
  /** 카탈로그 작품이면 비교로 바로 간다. 카탈로그 밖 곡이면 null */
  pieceId: number | null;
  workTitle: string;
  titles: ScreenWorkTitle[];
}

export interface ScreenWorkTitle {
  titleId: number;
  titleKo: string;
  kind: ScreenTitleKind;
  releaseYear: number | null;
}

export interface ScreenWorkPage {
  items: ScreenWork[];
  hasMore: boolean;
}

/** '그 대목 바로 듣기' 한 칸 */
export interface FeaturedScreenCue {
  cueId: number;
  titleId: number;
  titleKo: string;
  kind: ScreenTitleKind;
  posterPath: string | null;
  composerId: number;
  composerName: string;
  pieceId: number;
  workTitle: string;
  partLabel: string | null;
  sectorId: number;
}

/** 비교 영상이 실린 앨범(`/pieces/{id}/album-links` 의 album). 공개된 대표 연결만 온다 */
export interface LinkedAlbum {
  recordingId: number;
  title: string;
  coverUrl: string | null;
  year: string;
  label: string | null;
  appleMusicUrl: string | null;
}

/** 공개 비교 연주 하나가 실린 앨범. 연결 없는 연주는 목록에 없다 */
export interface PieceAlbumLink {
  performanceId: number;
  videoId: string;
  album: LinkedAlbum;
}

/** `/recordings/{id}/videos` 의 연주 한 줄. 이름은 오지 않아 비교 API 로 채운다 */
export interface RecordingVideoPerformance {
  performanceId: number;
  pieceId: number;
  artistId: number | null;
  sectorId: number;
  videoId: string;
  /** YouTube 영상 안 초 */
  startTime: number;
  endTime: number;
}
