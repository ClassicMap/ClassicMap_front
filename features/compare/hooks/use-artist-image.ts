import { useArtist } from '@/lib/query/hooks/use-artists';

/** 연주자 사진. 목록에 딸려 온 사진(`known`)이 없는 연주자만 상세로 채운다 */
export function useArtistImage(artistId: number | undefined, known: string | null): string | null {
  const artist = useArtist(known ? undefined : artistId);
  return known ?? artist.data?.imageUrl ?? null;
}
