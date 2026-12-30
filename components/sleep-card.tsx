import { MoonGlyph, NapGlyph, NightPalette } from '@/components/sleep-art';
import { useNowMinute } from '@/hooks/use-now';
import { useSleepReminder } from '@/hooks/use-sleep-reminder';
import { buildSleepPlan } from '@/lib/sleep';
import { sleepHeadline } from '@/lib/sleep-text';
import type { LogEvent } from '@/lib/types';
import { router, type Href } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg from 'react-native-svg';

type SleepCardProps = {
  events: LogEvent[];
  childName?: string;
  birthDate?: string;
};

/**
 * Skrót zakładki Sen na ekranie „Dzisiaj”. Ten ekran żyje przez cały czas
 * działania aplikacji, więc tutaj ustawiamy też przypomnienie o śnie.
 */
export function SleepCard({ events, childName, birthDate }: SleepCardProps) {
  const now = useNowMinute();
  const plan = useMemo(
    () => buildSleepPlan(events, { birthDate, now }),
    [events, birthDate, now]
  );
  useSleepReminder(plan, childName);
  const { label, value, hint } = sleepHeadline(plan, now);
  const isNight =
    plan.current?.kind === 'night' || plan.next?.kind === 'night';
  const Glyph = isNight ? MoonGlyph : NapGlyph;

  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push('/sleep' as Href)}
      accessibilityRole="button"
      accessibilityLabel={`Sen. ${label} ${value}. ${hint}`}
    >
      <Svg width={40} height={40} viewBox="-13 -13 26 26">
        <Glyph />
      </Svg>
      <View style={styles.texts}>
        <Text style={styles.headline}>
          {plan.state === 'unknown' ? 'Sen i drzemki' : `${label} ${value}`}
        </Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 18,
    borderRadius: 18,
    backgroundColor: NightPalette.card,
  },
  texts: {
    flex: 1,
  },
  headline: {
    fontSize: 16,
    fontWeight: '700',
    color: NightPalette.text,
  },
  hint: {
    marginTop: 3,
    fontSize: 13,
    color: NightPalette.textSecondary,
  },
  chevron: {
    fontSize: 22,
    color: NightPalette.textSecondary,
  },
});
