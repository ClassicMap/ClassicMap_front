// hooks/use-auth.ts
// 사용자 권한 확인 훅

import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-expo';
import { useQuery } from '@tanstack/react-query';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://34.60.221.92:1028/api';

export interface UserProfile {
  id: number;
  clerkId: string;
  email: string;
  role: 'admin' | 'moderator' | 'user';
  isFirstVisit: boolean;
  favoriteEra?: string;
}

/** '내 정보' 캐시(['me'])와 같이 로그아웃·계정 바뀜 때 지워지게 me 아래에 둔다 */
const authProfileKey = (clerkId: string | null) => ['me', 'auth-profile', clerkId] as const;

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
      const response = await fetch(`${API_BASE_URL}/users/clerk/${clerkId}`, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await getToken()}`,
        },
      });
      if (!response.ok) return null;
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
