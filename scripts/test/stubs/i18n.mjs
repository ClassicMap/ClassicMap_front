// 테스트용 문구 사전. 늘 한국어 원문을 돌려준다(lib/i18n/index.tsx 는 React Native 를 끌어온다)
export function getLocale() {
  return 'ko';
}
export function t(text, params) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name) =>
    params[name] === undefined ? whole : String(params[name])
  );
}
export function msg(text) {
  return text;
}
export function bilingual(ko, en) {
  return { ko, en: en && en.trim() ? en : null };
}
export function pick(ko) {
  return ko;
}
export function tBoth(text) {
  return { ko: text, en: null };
}
