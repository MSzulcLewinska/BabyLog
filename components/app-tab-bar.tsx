import { Palette } from '@/constants/theme';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import type { ComponentProps } from 'react';
import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type IconName = ComponentProps<typeof MaterialIcons>['name'];

const TABS = [
  { key: 'index', label: 'Dzisiaj', icon: 'today' },
  { key: 'history', label: 'Historia', icon: 'calendar-month' },
  { key: 'add', label: '', icon: 'add' },
  { key: 'stats', label: 'Statystyki', icon: 'bar-chart' },
  { key: 'settings', label: 'Ustawienia', icon: 'settings' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

const ICON_BOX = 28;

export function AppTabBar({ state }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;

  return (
    <View
      style={[
        styles.bar,
        {
          // Samsung/gesture nav zgłasza niski `bottom` mimo że pasek
          // systemowy faktycznie nachodzi na nasz. Dajemy minimum 14 px,
          // żeby przycisk „+" nigdy nie chował się pod navbarem.
          paddingBottom: Math.max(insets.bottom, 14),
        },
      ]}
    >
      {TABS.map((tab) => {
        const focused = current === tab.key;

        if (tab.key === 'add') {
          return (
            <Pressable
              key={tab.key}
              style={styles.centerSlot}
              onPress={() => {
                if (process.env.EXPO_OS === 'ios') {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }
                router.push('/activities' as Href);
              }}
            >
              <View style={styles.fab}>
                <MaterialIcons name="add" size={30} color="#FFFFFF" />
              </View>
            </Pressable>
          );
        }

        return (
          <Pressable
            key={tab.key}
            style={styles.item}
            onPress={() => {
              if (process.env.EXPO_OS === 'ios') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }

              const href =
                tab.key === 'index'
                  ? '/(tabs)'
                  : tab.key === 'history'
                    ? '/(tabs)/history'
                    : tab.key === 'stats'
                      ? '/(tabs)/stats'
                      : '/(tabs)/settings';
              router.navigate(href as Href);
            }}
          >
            <View style={styles.iconBox}>
              <MaterialIcons
                name={tab.icon}
                size={23}
                color={focused ? Palette.greenDark : Palette.textMuted}
              />
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    backgroundColor: Palette.card,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: 8,
    paddingHorizontal: 6,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  iconBox: {
    width: ICON_BOX,
    height: ICON_BOX,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  label: {
    fontSize: 10,
    color: Palette.textMuted,
    fontWeight: '500',
  },
  labelActive: {
    color: Palette.greenDark,
    fontWeight: '700',
  },
  centerSlot: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'flex-end',
    // FAB wystaje nad pasek — dajemy mu miejsce, żeby dolna część
    // przycisku nie chowała się za paskiem nawigacji systemu.
    paddingBottom: 6,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -20,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
