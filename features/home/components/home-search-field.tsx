import { Icon } from '@/components/ui/icon';
import { t, useLocale } from '@/lib/i18n';
import { type Href, useRouter } from 'expo-router';
import { SearchIcon } from 'lucide-react-native';
import * as React from 'react';
import { TextInput, View } from 'react-native';

/** 폰 홈 맨 위 검색 칸. 검색어를 넣고 검색을 누르면 둘러보기 탭에서 결과를 보여 준다 */
export function HomeSearchField() {
  useLocale();
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const submit = () => {
    const q = query.trim();
    if (!q) return;
    router.push(`/search?q=${encodeURIComponent(q)}` as Href);
    setQuery('');
  };
  return (
    <View className="h-11 flex-row items-center gap-2.5 rounded-full border border-border-strong bg-surface-2 px-4">
      <Icon as={SearchIcon} size={18} className="text-foreground-subtle" />
      <TextInput
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={submit}
        placeholder={t('작곡가, 연주자, 작품 검색')}
        placeholderTextColor="hsl(33 6% 46%)"
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={t('검색어')}
        className="flex-1 text-base text-foreground web:outline-none"
      />
    </View>
  );
}
