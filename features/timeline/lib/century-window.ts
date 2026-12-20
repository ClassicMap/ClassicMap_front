/**
 * 세기 타임라인(B2): 세기 탭 하나에 그 세기를 산 주요 작곡가를 한 줄씩 놓고, 고른 해에 세로선을 긋는다.
 * 화면 px 계산은 컴포넌트가 하고, 여기는 연도만 다룬다.
 */

export interface CenturyWindow {
  /** 세기 첫해(1800 = 19세기) */
  century: number;
  /** 화면에 그리는 연도 범위. 앞뒤로 조금 넉넉히 둬서 세기 경계를 넘는 생애가 잘리지 않게 한다 */
  from: number;
  to: number;
  /** 고를 수 있는 해 */
  minYear: number;
  maxYear: number;
  /** 처음 열 때 고른 해 */
  defaultYear: number;
}

export interface LifeSpan {
  birthYear: number;
  /** 살아 있는 작곡가는 null */
  deathYear: number | null;
}

/** 처음 고른 해: 바흐가 태어난 해, 베토벤이 태어난 해, 베토벤이 죽은 해, 「봄의 제전」 초연, 21세기 첫 10년 */
const DEFAULT_YEARS: Record<number, number> = {
  1600: 1685,
  1700: 1770,
  1800: 1827,
  1900: 1913,
  2000: 2010,
};

export const CENTURIES = [1600, 1700, 1800, 1900, 2000] as const;

export function centuryWindow(century: number, currentYear: number): CenturyWindow {
  const maxYear = Math.min(century + 99, currentYear);
  // 21세기는 아직 짧아 앞 세기 사람이 대부분이다. 앞쪽을 넓게 보여 준다
  const from = century >= 2000 ? century - 60 : century - 10;
  const to = century >= 2000 ? Math.max(century + 30, currentYear + 4) : century + 110;
  return {
    century,
    from,
    to,
    minYear: century,
    maxYear,
    defaultYear: Math.min(DEFAULT_YEARS[century] ?? century + 50, maxYear),
  };
}

export function clampYear(window: CenturyWindow, year: number): number {
  return Math.max(window.minYear, Math.min(window.maxYear, Math.round(year)));
}

/** 그 세기 안에 성인이 된 나이. 세기 끝에 아직 어린 사람은 다음 세기 탭에 둔다 */
const ADULT_AGE = 18;

/** 그 세기를 산 사람(세기 안에 살아 있었고, 세기가 끝나기 전에 성인이 된 사람)을 태어난 순으로 */
export function composersInCentury<T extends LifeSpan & { name: string }>(
  items: readonly T[],
  window: CenturyWindow,
  currentYear: number
): T[] {
  return items
    .filter(
      (item) =>
        Number.isFinite(item.birthYear) &&
        item.birthYear > 0 &&
        item.birthYear <= window.century + 99 - ADULT_AGE &&
        (item.deathYear ?? currentYear) >= window.minYear
    )
    .sort((a, b) => a.birthYear - b.birthYear || a.name.localeCompare(b.name));
}

export interface LifeAtYear {
  alive: boolean;
  age: number;
  /** 그해에 죽었다 */
  died: boolean;
}

export function lifeAt(span: LifeSpan, year: number, currentYear: number): LifeAtYear {
  const end = span.deathYear ?? currentYear;
  return {
    alive: span.birthYear <= year && year <= end,
    age: year - span.birthYear,
    died: span.deathYear !== null && span.deathYear === year,
  };
}

/** 시대(PERIODS 의 연도 범위)에서 열 세기: 시대 한가운데가 든 세기. 범위 밖이면 가까운 끝 세기 */
export function centuryForRange(startYear: number, endYear: number): number {
  const middle = (startYear + endYear) / 2;
  const century = Math.floor(middle / 100) * 100;
  return Math.max(CENTURIES[0], Math.min(CENTURIES[CENTURIES.length - 1], century));
}
