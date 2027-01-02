import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MyPageAPI,
  type FavoriteGroups,
  type FavoritePerformanceItem,
  isApiUnavailable,
  type ProfileVisibility,
  type PublicProfileResponse,
  type RatedConcertListItem,
  type UpdateProfileVisibilityInput,
} from '@/lib/api/client';
import { refreshQueries } from '@/lib/query/refresh-queries';

export const MY_PAGE_QUERY_KEYS = {
  ratings: ['me', 'ratings'] as const,
  favorites: ['me', 'favorites'] as const,
  // 담기·빼기가 favorites 를 무효화하면 같이 새로 받게 그 아래에 둔다
  favoritePerformances: ['me', 'favorites', 'performances'] as const,
  profileVisibility: ['me', 'profileVisibility'] as const,
  publicProfile: (userId: number) => ['users', userId, 'publicProfile'] as const,
};

export function useMyRatings(enabled: boolean = true) {
  return useQuery<RatedConcertListItem[]>({
    queryKey: MY_PAGE_QUERY_KEYS.ratings,
    queryFn: () => MyPageAPI.getRatings(),
    enabled,
  });
}

export function useMyFavorites(enabled: boolean = true) {
  return useQuery<FavoriteGroups>({
    queryKey: MY_PAGE_QUERY_KEYS.favorites,
    queryFn: () => MyPageAPI.getFavorites(),
    enabled,
  });
}

/** 연주 레퍼토리. 백엔드가 아직 모르면 빈 목록으로 조용히 넘어간다 */
export function useMyFavoritePerformances(enabled: boolean = true) {
  return useQuery<FavoritePerformanceItem[]>({
    queryKey: MY_PAGE_QUERY_KEYS.favoritePerformances,
    queryFn: async () => {
      try {
        return await MyPageAPI.getFavoritePerformances();
      } catch (error) {
        if (isApiUnavailable(error)) return [];
        throw error;
      }
    },
    enabled,
    staleTime: 60_000,
  });
}

export function useProfileVisibility(enabled: boolean = true) {
  return useQuery<ProfileVisibility>({
    queryKey: MY_PAGE_QUERY_KEYS.profileVisibility,
    queryFn: () => MyPageAPI.getProfileVisibility(),
    enabled,
  });
}

export function useUpdateProfileVisibility() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateProfileVisibilityInput) => MyPageAPI.updateProfileVisibility(input),
    onSuccess: (profile) => {
      queryClient.setQueryData(MY_PAGE_QUERY_KEYS.profileVisibility, profile);
      void refreshQueries(queryClient, {
        queryKey: MY_PAGE_QUERY_KEYS.publicProfile(profile.userId),
      });
    },
  });
}

export function usePublicProfile(userId: number | undefined) {
  return useQuery<PublicProfileResponse | null>({
    queryKey: userId ? MY_PAGE_QUERY_KEYS.publicProfile(userId) : ['users', 'unknown'],
    queryFn: () => MyPageAPI.getPublicProfile(userId!),
    enabled: typeof userId === 'number' && userId > 0,
  });
}
