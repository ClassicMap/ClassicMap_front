/**
 * RN Image 의 cover 는 늘 그림의 가운데를 남긴다. 세로로 긴 초상은 이마가 잘리므로,
 * 앱은 웹의 object-fit: cover + object-position 과 같은 크기와 자리를 직접 계산한다
 */

/** 오른쪽에 정사각으로 세우는 초상의 초점. 웹과 앱이 같이 쓴다 */
export const SIDE_FOCAL_POINT = '50% 30%';

interface Size {
  width: number;
  height: number;
}

/** 칸을 다 덮을 만큼 키운 그림 크기 (object-fit: cover) */
export function coverSize(natural: Size, box: Size): Size {
  const scale = Math.max(box.width / natural.width, box.height / natural.height);
  return { width: natural.width * scale, height: natural.height * scale };
}

/** 칸보다 큰 그림에서 넘치는 만큼을 초점('x% y%') 비율로 민 자리 (object-position) */
export function focalOffset(
  drawn: Size,
  box: Size,
  focalPoint: string
): { left: number; top: number } {
  const [focusX, focusY] = parseFocalPoint(focalPoint);
  return {
    left: Math.round((box.width - drawn.width) * focusX),
    top: Math.round((box.height - drawn.height) * focusY),
  };
}

function parseFocalPoint(focalPoint: string): [number, number] {
  const match = /^(\d{1,3})% (\d{1,3})%$/.exec(focalPoint.trim());
  if (!match) return [0.5, 0.22];
  return [Math.min(100, Number(match[1])) / 100, Math.min(100, Number(match[2])) / 100];
}
