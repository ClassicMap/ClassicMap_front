// hooks/use-auth.ts
// 사용자 권한 확인 훅

import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-expo';
import { useQuery } from '@tanstack/react-query';

import { fetchAnswer } from '@/lib/api/answer-retry';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://34.60.221.92:1028/api';

export interface UserProfile {
  id: number;
  clerkId: string;
  email: string;
  role: 'admin' | 'moderator' | 'user';
  isFirstVisit: boolean;
  favoriteEra?: string;
}

/**
 * 키에 계정 id 가 있어 계정이 섞이지 않는다. ['me'] 밖에 둔다: 루트가 계정이 바뀔 때 ['me'] 를 지우는데,
 * 그보다 먼저 시작한 첫 요청이 지워지면 loading 이 끝나지 않을 수 있다
 */
const authProfileKey = (clerkId: string | null) => ['auth-profile', clerkId] as const;

export function useAuth() {
  const { user, isLoaded } = useUser();
  const { getToken } = useClerkAuth();

  // 프로필(권한)은 화면마다 effect 로 받지 않고 한 캐시를 같이 쓴다. 앱의 탭 화면은 가려질 때(React Activity)
  // effect 가 정리됐다가 다시 보일 때 다시 돈다. effect 로 받으면 상세에서 돌아올 때마다 loading 이 켜져
  // 레퍼토리가 스켈레톤으로 바뀌고 목록이 새로 그려져 스크롤·고른 칩이 처음으로 돌아갔다
  const clerkId = user?.id ?? null;
  const profileQuery = useQuery<UserProfile | null>({
    queryKey: authProfileKey(clerkId),
    queryFn: async () => {
      if (!clerkId) return null;
      const response = await fetchAnswer(`${API_BASE_URL}/users/clerk/${clerkId}`, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await getToken()}`,
        },
      });
      // 실패를 null 로 캐시하면 앱을 다시 켤 때까지 권한이 꺼진 채로 남는다. 오류로 두면 다음 화면에서 다시 받는다
      if (!response.ok) throw new Error(`프로필을 불러오지 못했어요 (${response.status})`);
      return (await response.json()) as UserProfile;
    },
    // Clerk가 아직 로드 중이면 로그인 여부를 모르므로 계속 로딩으로 둔다
    // (여기서 끝내면 새로고침 때 로그인한 사용자가 로그인 화면으로 튕긴다)
    enabled: isLoaded && !!clerkId,
    staleTime: 10 * 60_000,
    retry: false,
  });

  const profile = user ? (profileQuery.data ?? null) : null;
  // 처음 받는 동안만 로딩이다. 이미 받은 프로필을 다시 확인하는 동안에는 화면을 바꾸지 않는다
  const loading = !isLoaded || (!!user && profileQuery.isPending);
  const isAdmin = profile?.role === 'admin';
  const isModerator = profile?.role === 'moderator';
  const canEdit = isAdmin || isModerator;
  const isSignedIn = isLoaded && !!user;

  return {
    user,
    profile,
    loading,
    isSignedIn,
    isAdmin,
    isModerator,
    canEdit,
    getToken,
  };
}
