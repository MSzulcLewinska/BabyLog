import { EventTimeline } from '@/components/event-timeline';
import { SleepCard } from '@/components/sleep-card';
import { Palette } from '@/constants/theme';
import { useLiveData } from '@/hooks/use-live-data';
import { useLiveEvents } from '@/hooks/use-live-events';
import { useCurrentMinute, useNowMinute } from '@/hooks/use-now';
import { formatLongDate, parseDateKey } from '@/lib/dates';
import { syncPlanNotifications } from '@/lib/notifications';
import { describeReminder } from '@/lib/reminders';
import { eventsForDay, timeOnDay } from '@/lib/sleep';
import { loadChild, loadPlans, removeEvent } from '@/lib/storage';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const events = useLiveEvents();
  const child = useLiveData(loadChild);
  const livePlans = useLiveData(loadPlans);

  useEffect(() => {
    if (livePlans && livePlans.length > 0) {
      void syncPlanNotifications(livePlans);
    }
  }, [livePlans]);

  // Ekran żyje od uruchomienia aplikacji — data musi się odświeżać po
  // północy i po powrocie z tła, inaczej nowe wpisy trafiają do „jutra”.
  const { dateKey: todayKey, time: nowTime } = useCurrentMinute();
  const now = useNowMinute();

  const upcomingPlans = useMemo(() => {
    return (livePlans ?? [])
      .filter(
        (plan) =>
          plan.date > todayKey ||
          (plan.date === todayKey && plan.time > nowTime)
      )
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .slice(0, 3);
  }, [livePlans, todayKey, nowTime]);

  const todayEvents = eventsForDay(events ?? [], todayKey, now).sort((a, b) =>
    timeOnDay(b, todayKey).localeCompare(timeOnDay(a, todayKey))
  );

  const milkAmount = todayEvents.reduce((sum, event) => {
    if (event.kind !== 'milk') return sum;
    const amount = Number(event.amount);
    return Number.isFinite(amount) ? sum + amount : sum;
  }, 0);

  const poopCount = todayEvents.filter((event) => event.kind === 'poop').length;
  const vitaminGiven = todayEvents.some(
    (event) => event.kind === 'drops' && event.dropKind === 'vitamin-d'
  );

  const handleDeleteEvent = (eventId: string) => {
    const event = todayEvents.find((item) => item.id === eventId);
    Alert.alert(
      'Usunąć wpis?',
      event ? `Usunąć „${event.title}" (${event.time})?` : 'Usunąć ten wpis?',
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Usuń',
          style: 'destructive',
          onPress: () => {
            removeEvent(eventId).catch((error: unknown) => {
              Alert.alert(
                'Nie udało się usunąć',
                error instanceof Error ? error.message : 'Spróbuj ponownie.'
              );
            });
          },
        },
      ]
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 24,
        }}
      >
        <View style={styles.container}>
          <View style={styles.header}>
            <Pressable
              style={styles.babyInfo}
              onPress={() => router.push('/(tabs)/settings' as Href)}
            >
              {child?.photoUri ? (
                <Image
                  source={{ uri: child.photoUri }}
                  style={styles.avatar}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {(child?.name ?? '').charAt(0)}
                  </Text>
                </View>
              )}
              <View>
                <Text style={styles.babyName}>{child?.name ?? ''}</Text>
                <Text style={styles.date}>
                  {formatLongDate(parseDateKey(todayKey))}
                </Text>
              </View>
            </Pressable>
            <View style={styles.headerButtons}>
              <Pressable
                style={styles.roundButton}
                onPress={() => router.push('/plans' as Href)}
              >
                <Text style={styles.bellIcon}>🔔</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.summaryCard}>
            <SummaryCell label="Mleko" value={`${milkAmount} ml`} />
            <View style={styles.divider} />
            <SummaryCell label="Kupa" value={`${poopCount} razy`} />
            <View style={styles.divider} />
            <SummaryCell
              label="Witaminy"
              value={vitaminGiven ? '1/1' : '0/1'}
            />
          </View>

          {events ? (
            <SleepCard
              events={events}
              childName={child?.name}
              birthDate={child?.birthDate}
            />
          ) : null}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Dzisiaj</Text>
            <Text style={styles.sectionCount}>
              {todayEvents.length} zdarzeń
            </Text>
          </View>

          <EventTimeline
            events={todayEvents}
            dateKey={todayKey}
            onPressEvent={(event) =>
              router.push(`/event-detail?id=${event.id}` as Href)
            }
            onDeleteEvent={(event) => handleDeleteEvent(event.id)}
          />

          {upcomingPlans.length > 0 && (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Zaplanowane</Text>
                <Pressable
                  hitSlop={6}
                  onPress={() => router.push('/plans' as Href)}
                >
                  <Text style={styles.sectionLink}>Wszystkie ›</Text>
                </Pressable>
              </View>
              <View style={styles.plansCard}>
                {upcomingPlans.map((plan, index) => (
                  <Pressable
                    key={`${plan.id}-${index}`}
                    style={[
                      styles.planRow,
                      index === upcomingPlans.length - 1 && styles.lastRow,
                    ]}
                    onPress={() => router.push('/plans' as Href)}
                  >
                    <View
                      style={[
                        styles.planIconWrap,
                        { backgroundColor: `${plan.color}22` },
                      ]}
                    >
                      <Text style={styles.planIcon}>{plan.icon}</Text>
                    </View>
                    <View style={styles.planTexts}>
                      <Text style={styles.planTitle}>{plan.title}</Text>
                      <Text style={styles.planReminder} numberOfLines={1}>
                        🔔 {describeReminder(plan)}
                        {plan.reminderNote ? ` · ${plan.reminderNote}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.planTime}>
                      {plan.date === todayKey ? 'Dziś' : plan.date}
                      {'\n'}
                      {plan.time}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  container: {
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  babyInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: Palette.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: {
    fontSize: 38,
    fontWeight: '700',
    color: Palette.greenDark,
  },
  babyName: {
    fontSize: 22,
    fontWeight: '700',
    color: Palette.text,
  },
  date: {
    fontSize: 13,
    color: Palette.textSecondary,
    marginTop: 4,
  },
  calendarButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  roundButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellIcon: {
    fontSize: 22,
    lineHeight: 26,
  },
  summaryCard: {
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginBottom: 5,
  },
  summaryValue: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.greenDark,
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: Palette.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 3,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.text,
  },
  sectionCount: {
    fontSize: 12,
    color: Palette.textMuted,
  },
  sectionLink: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.greenDark,
  },
  plansCard: {
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
    marginBottom: 18,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F0',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  planIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  planIcon: {
    fontSize: 17,
  },
  planTexts: {
    flex: 1,
    marginRight: 8,
  },
  planTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.text,
  },
  planReminder: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  planTime: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textSecondary,
    textAlign: 'right',
  },
});
