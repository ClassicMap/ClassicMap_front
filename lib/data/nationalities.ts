import { msg, t } from '@/lib/i18n';

/**
 * 국적 코드(ISO 3166-1 alpha-2) → 한국어 나라 이름. 영어는 문구 사전(COMMON 의 나라 이름)에서 옮긴다.
 * Hermes 의 Intl.DisplayNames 지원은 기기에서 확인하지 않았고 웹도 브라우저마다 표기가 갈려, 모든 플랫폼에서 이 표로 통일한다.
 * 운영 연주자·작곡가 국적에 나오는 나라 위주이고, 표에 없는 코드는 코드 그대로 보인다.
 * SU·YU·CS·DD 는 ISO 에서 빠진 옛 나라 코드다(백엔드가 옛 나라를 이 코드로 낼 때를 위해 둔다).
 */
const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  AL: msg('알바니아'),
  AM: msg('아르메니아'),
  AR: msg('아르헨티나'),
  AT: msg('오스트리아'),
  AU: msg('호주'),
  AZ: msg('아제르바이잔'),
  BA: msg('보스니아 헤르체고비나'),
  BE: msg('벨기에'),
  BG: msg('불가리아'),
  BR: msg('브라질'),
  BY: msg('벨라루스'),
  CA: msg('캐나다'),
  CH: msg('스위스'),
  CL: msg('칠레'),
  CN: msg('중국'),
  CO: msg('콜롬비아'),
  CU: msg('쿠바'),
  CY: msg('키프로스'),
  CZ: msg('체코'),
  DE: msg('독일'),
  DK: msg('덴마크'),
  EC: msg('에콰도르'),
  EE: msg('에스토니아'),
  EG: msg('이집트'),
  ES: msg('스페인'),
  FI: msg('핀란드'),
  FR: msg('프랑스'),
  GB: msg('영국'),
  GE: msg('조지아'),
  GR: msg('그리스'),
  GT: msg('과테말라'),
  HK: msg('홍콩'),
  HR: msg('크로아티아'),
  HU: msg('헝가리'),
  ID: msg('인도네시아'),
  IE: msg('아일랜드'),
  IL: msg('이스라엘'),
  IN: msg('인도'),
  IR: msg('이란'),
  IS: msg('아이슬란드'),
  IT: msg('이탈리아'),
  JP: msg('일본'),
  KP: msg('북한'),
  KR: msg('대한민국'),
  KZ: msg('카자흐스탄'),
  LB: msg('레바논'),
  LT: msg('리투아니아'),
  LU: msg('룩셈부르크'),
  LV: msg('라트비아'),
  MC: msg('모나코'),
  MD: msg('몰도바'),
  MK: msg('북마케도니아'),
  MX: msg('멕시코'),
  MY: msg('말레이시아'),
  NL: msg('네덜란드'),
  NO: msg('노르웨이'),
  NP: msg('네팔'),
  NZ: msg('뉴질랜드'),
  PE: msg('페루'),
  PH: msg('필리핀'),
  PK: msg('파키스탄'),
  PL: msg('폴란드'),
  PR: msg('푸에르토리코'),
  PT: msg('포르투갈'),
  RO: msg('루마니아'),
  RS: msg('세르비아'),
  RU: msg('러시아'),
  SE: msg('스웨덴'),
  SG: msg('싱가포르'),
  SI: msg('슬로베니아'),
  SK: msg('슬로바키아'),
  TH: msg('태국'),
  TR: msg('튀르키예'),
  TW: msg('대만'),
  UA: msg('우크라이나'),
  US: msg('미국'),
  UY: msg('우루과이'),
  UZ: msg('우즈베키스탄'),
  VE: msg('베네수엘라'),
  VN: msg('베트남'),
  ZA: msg('남아프리카공화국'),
  CS: msg('체코슬로바키아'),
  DD: msg('동독'),
  SU: msg('소련'),
  YU: msg('유고슬라비아'),
};

/** 표의 한국어 이름. 테스트가 영어 사전과 맞춰 보려고 내보낸다 */
export function countryNameKo(code: string): string | null {
  return COUNTRY_NAMES[code.toUpperCase()] ?? null;
}

export function countryCodes(): string[] {
  return Object.keys(COUNTRY_NAMES);
}

/** 화면 언어의 나라 이름. 모르는 코드는 코드 그대로 */
export function countryName(code: string): string {
  const name = countryNameKo(code);
  return name ? t(name) : code.toUpperCase();
}

/** 국적을 가진 사람(연주자·작곡가) */
export interface NationalityFields {
  nationality?: string | null;
  /** 국적 코드(ISO 3166-1 alpha-2), 대표 국적이 첫째 */
  nationalities?: string[];
}

/**
 * 연주자·작곡가 머리 줄의 국적. 국적 코드가 있으면 「대한민국/일본」처럼 나라 이름을 빗금으로 잇고(머리 줄의 「 · 」와 가리려고),
 * 없으면(옛 응답·저장된 캐시) 예전처럼 nationality 문자열을 옮겨 쓴다.
 */
export function nationalityLine(person: NationalityFields): string | null {
  const codes = person.nationalities ?? [];
  if (codes.length > 0) return codes.map(countryName).join('/');
  return person.nationality ? t(person.nationality) : null;
}
