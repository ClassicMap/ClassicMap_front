import { File } from 'expo-file-system';

/**
 * 앱에서 고른 사진을 FormData 에 넣을 파일 조각. SDK 56 부터 앱의 기본 fetch 가 expo/fetch 라
 * React Native 식 `{ uri, name, type }` 객체를 보내지 못한다. expo-file-system 의 File 은 Blob 처럼 읽힌다
 */
export function nativeUploadPart(uri: string): Blob {
  return new File(uri);
}
