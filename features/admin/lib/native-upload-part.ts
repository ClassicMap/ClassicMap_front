import { File } from 'expo-file-system';

/**
 * 앱에서 고른 사진을 FormData 에 넣을 파일 조각. SDK 56 부터 앱의 기본 fetch 가 expo/fetch 라
 * React Native 식 `{ uri, name, type }` 객체를 보내지 못한다. expo/fetch 는 조각의 `bytes()` 로 내용을,
 * `name`·`type` 으로 파일 이름·MIME 을 읽는다. 확장자가 없는 주소는 이름·MIME 이 비어 서버가 이미지로
 * 받지 못하니 예전처럼 jpg 로 채운다
 */
export function nativeUploadPart(uri: string, fallbackName: string): Blob {
  const file = new File(uri);
  const base = file.name || fallbackName;
  const name = /\.\w+$/.test(base) ? base : `${base}.jpg`;
  const extension = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase();
  const type =
    file.type || (extension ? `image/${extension === 'jpg' ? 'jpeg' : extension}` : 'image/jpeg');
  const part = { name, type, bytes: () => file.bytes() };
  return part as unknown as Blob;
}
