import { NightPalette, NightSky } from '@/components/sleep-art';
import { SleepRing, type RingItem } from '@/components/sleep-ring';
import { TimeField } from '@/components/time-field';
import { Palette } from '@/constants/theme';
import { useLiveData } from '@/hooks/use-live-data';
import { useLiveEvents } from '@/hooks/use-live-events';
import { useNowMinute } from '@/hooks/use-now';
import { formatDurationMinutes } from '@/lib/dates';
import {
  buildSleepPlan,
  FULL_CONFIDENCE_DAYS,
  latestMomentAt,
  momentWithin,
  nightBreaks,
  sleptMinutes,
  type Sleep,
  type SleepPlan,
} from '@/lib/sleep';
import {
  addWakeUp,
  endSleep,
  endWakeUp,
  startSleep,
  startWakeUp,
} from '@/lib/sleep-log';
import {
  loadSleepReminderEnabled,
  saveSleepReminderEnabled,
} from '@/lib/sleep-reminder';
import {
  aboutMinutesOfDay,
  aboutText,
  clockText,
  durationBetween,
  sleepHeadline,
  sleepReminder,
} from '@/lib/sleep-text';
import { ensureNotificationSetup } from '@/lib/reminders';
import { loadChild } from '@/lib/storage';
import { useIsFocused } from '@react-navigation/native';
import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const MINUTE = 60_000;

type SheetMode = 'start' | 'end' | 'wake';

export default function SleepScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const events = useLiveEvents();
  const child = useLiveData(loadChild);
  const now = useNowMinute();
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetMode | null>(null);

  const birthDate = child?.birthDate;
  const plan = useMemo(
    () => buildSleepPlan(events ?? [], { birthDate, now }),
    [events, birthDate, now]
  );
  const { current, currentWakeUp } = plan;

  /** Jeden zapis naraz; błąd (np. rola obserwatora) widać od razu. */
  const run = async (action: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      Alert.alert(
        'Nie udało się zapisać',
        error instanceof Error && error.message
          ? error.message
          : 'Spróbuj ponownie.'
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Przebudzenie można dopisać do trwającego snu albo do ostatniej nocy.
  const wakeUpTargets: Sleep[] = current
    ? [current]
    : (plan.lastNight?.segments ?? []);

  /** Zwraca komunikat błędu albo `null`, gdy zapis się udał. */
  const saveSheet = async (from: Date, to: Date): Promise<string | null> => {
    const realNow = Date.now();

    if (sheet === 'start') {
      const start = latestMomentAt(from, realNow);
      const lastEnd = Math.max(
        plan.lastNight?.end ?? 0,
        ...plan.naps.map((nap) => nap.end ?? 0)
      );
      if (start < lastEnd) {
        return `O ${clockText(start)} dziecko jeszcze spało (do ${clockText(lastEnd)}).`;
      }
      if (realNow - start > 14 * 60 * MINUTE) {
        return 'Ta godzina jeszcze nie minęła. Minioną noc dodasz przyciskiem „Dodaj miniony sen”.';
      }
      return (await run(() => startSleep(start))) ? null : '';
    }

    if (sheet === 'end' && current) {
      const end = momentWithin(to, current.start, realNow);
      if (end === null || end - current.start < MINUTE) {
        return `Podaj godzinę między ${clockText(current.start)} a teraz.`;
      }
      return (await run(() => endSleep(current, end))) ? null : '';
    }

    if (sheet === 'wake') {
      for (const sleep of wakeUpTargets) {
        const limit = sleep.end ?? realNow;
        const start = momentWithin(from, sleep.start, limit);
        const end = start === null ? null : momentWithin(to, start, limit);
        if (start === null || end === null || end - start < MINUTE) continue;
        return (await run(() => addWakeUp(start, end))) ? null : '';
      }
      const first = wakeUpTargets[0];
      const last = wakeUpTargets[wakeUpTargets.length - 1];
      return first && last
        ? `Przebudzenie musi się mieścić między ${clockText(first.start)} a ${
            last.end === null ? 'teraz' : clockText(last.end)
          }, a „Do” być później niż „Od”.`
        : 'Najpierw zapisz sen.';
    }
    return null;
  };

  const addPastSleep = () =>
    router.push({
      pathname: '/log',
      params: { kind: 'custom', activityId: 'sleep', from: 'sleep' },
    } as Href);

  return (
    <View style={styles.screen}>
      {/* Tylko na wierzchu — inaczej jasne ikony zostałyby na jasnych ekranach. */}
      {isFocused ? <StatusBar style="light" /> : null}
      <NightSky />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Wróć"
        >
          <Text style={styles.back}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Sen</Text>
        <View style={styles.headerSide} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <PlanRing plan={plan} now={now} loading={events === null} />

        <DayPlan plan={plan} now={now} onAddPast={addPastSleep} />

        {wakeUpTargets.length > 0 ? (
          <WakeUps plan={plan} now={now} onAdd={() => setSheet('wake')} />
        ) : null}

        <ReminderCard plan={plan} now={now} />

        <RhythmCard plan={plan} />
      </ScrollView>

      <View
        style={[
          styles.dock,
          { paddingBottom: 12 + Math.max(insets.bottom, 14) },
        ]}
      >
        {current ? (
          <>
            <View style={styles.dockRow}>
              <Elapsed key={plan.since} since={plan.since ?? now} sleep={current} />
              <Text style={styles.dockTarget}>
                {currentWakeUp
                  ? `sen od ${clockText(current.start)}`
                  : plan.expectedEnd !== null
                    ? `do ${aboutText(plan.expectedEnd)}`
                    : ''}
              </Text>
            </View>
            {!currentWakeUp && plan.expectedEnd !== null ? (
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(
                        100,
                        Math.max(
                          0,
                          ((now - current.start) /
                            (plan.expectedEnd - current.start)) *
                            100
                        )
                      )}%`,
                    },
                  ]}
                />
              </View>
            ) : null}
            <View style={styles.dockButtons}>
              <DockButton
                label={currentWakeUp ? 'Śpi dalej' : 'Przebudzenie'}
                disabled={busy}
                onPress={() =>
                  void run(() =>
                    currentWakeUp
                      ? endWakeUp(currentWakeUp, Date.now())
                      : startWakeUp(Date.now())
                  )
                }
              />
              <DockButton
                label={
                  currentWakeUp
                    ? `Koniec snu o ${clockText(currentWakeUp.start)}`
                    : 'Koniec snu'
                }
                primary
                disabled={busy}
                onPress={() => void run(() => endSleep(current, Date.now()))}
              />
            </View>
            {!currentWakeUp ? (
              <DockLink
                label="Obudziło się wcześniej? Ustaw godzinę"
                onPress={() => setSheet('end')}
              />
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.dockButtons}>
              <DockButton
                label="Zaczyna spać"
                primary
                disabled={busy || events === null}
                onPress={() => void run(() => startSleep(Date.now()))}
              />
            </View>
            <DockLink
              label="Zasnęło wcześniej? Ustaw godzinę"
              onPress={() => setSheet('start')}
            />
          </>
        )}
      </View>

      {sheet ? (
        <TimeSheet
          mode={sheet}
          busy={busy}
          onClose={() => setSheet(null)}
          onSave={saveSheet}
        />
      ) : null}
    </View>
  );
}

// ---------- Pierścień ----------

function PlanRing({
  plan,
  now,
  loading,
}: {
  plan: SleepPlan;
  now: number;
  loading: boolean;
}) {
  const headline = loading
    ? { label: 'Wczytuję…', value: '', hint: '' }
    : sleepHeadline(plan, now);
  const night =
    plan.current?.kind === 'night' || plan.nightWaking ? plan.lastNight : null;

  let ring: Omit<Parameters<typeof SleepRing>[0], 'children' | 'now'>;

  if (night) {
    const morning = plan.expectedEnd ?? plan.next?.end ?? now;
    ring = {
      mode: 'night',
      from: night.start,
      to: Math.max(morning, now),
      startLabel: clockText(night.start),
      endLabel: aboutText(morning),
      items: nightBreaks(night).map((item) => ({
        key: `wake-${item.start}`,
        start: item.start,
        end: item.end ?? now,
        state: 'wake' as const,
      })),
    };
  } else {
    const items: RingItem[] = plan.naps.map((nap) => ({
      key: nap.event.id,
      start: nap.start,
      end: nap.end ?? Math.max(plan.expectedEnd ?? now, now),
      state: nap.end === null ? 'active' : 'done',
    }));
    plan.upcoming
      .filter((sleep) => sleep.kind === 'nap')
      .forEach((nap, index) => {
        const start = Math.max(nap.start, now);
        items.push({
          key: `plan-${index}`,
          start,
          end: nap.end,
          state: 'planned',
          labels:
            index === 0
              ? [clockText(roundTo5(start)), clockText(roundTo5(nap.end))]
              : undefined,
        });
      });
    ring = {
      mode: 'day',
      from: plan.dayStart,
      to: Math.max(plan.bedtime, plan.dayStart + 60 * MINUTE),
      startLabel: plan.dayStartKnown
        ? clockText(plan.dayStart)
        : aboutText(plan.dayStart),
      endLabel: aboutText(plan.bedtime),
      items,
    };
  }

  return (
    <SleepRing {...ring} now={now}>
      <Text style={styles.ringLabel}>{headline.label}</Text>
      {headline.value ? (
        <Text
          style={[
            styles.ringValue,
            headline.value.length > 8 && styles.ringValueLong,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {headline.value}
        </Text>
      ) : null}
      {headline.hint ? (
        <Text style={styles.ringHint}>{headline.hint}</Text>
      ) : null}
    </SleepRing>
  );
}

function roundTo5(ms: number): number {
  return Math.round(ms / (5 * MINUTE)) * 5 * MINUTE;
}

// ---------- Plan dnia ----------

function DayPlan({
  plan,
  now,
  onAddPast,
}: {
  plan: SleepPlan;
  now: number;
  onAddPast: () => void;
}) {
  const { lastNight, naps, upcoming } = plan;
  const nightSlept =
    lastNight?.segments.reduce(
      (sum, segment) => sum + sleptMinutes(segment, now),
      0
    ) ?? 0;
  const openEvent = (sleep: Sleep) =>
    router.push(`/event-detail?id=${sleep.event.id}` as Href);

  // Noc jest częścią tego dnia, jeśli trwa albo skończyła się dziś rano.
  const nightEntry =
    lastNight &&
    (lastNight.end === null || plan.dayStartKnown || plan.nightWaking)
      ? lastNight
      : null;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Dzisiejszy sen</Text>

      {nightEntry ? (
        <PlanRow
          title="Noc"
          time={`${clockText(nightEntry.start)} – ${
            nightEntry.end === null ? 'trwa' : clockText(nightEntry.end)
          }`}
          detail={formatDurationMinutes(nightSlept)}
          onPress={() =>
            openEvent(nightEntry.segments[nightEntry.segments.length - 1])
          }
        />
      ) : null}

      {naps.map((nap, index) => (
        <PlanRow
          key={nap.event.id}
          title={`Drzemka ${index + 1}`}
          time={`${clockText(nap.start)} – ${
            nap.end === null ? 'trwa' : clockText(nap.end)
          }`}
          detail={formatDurationMinutes(sleptMinutes(nap, now))}
          onPress={() => openEvent(nap)}
        />
      ))}

      {!plan.nightWaking &&
        upcoming.map((sleep, index) => (
          <PlanRow
            key={`plan-${index}`}
            planned
            title={
              sleep.kind === 'night'
                ? 'Sen nocny'
                : `Drzemka ${naps.length + index + 1}`
            }
            time={sleep.start <= now ? 'teraz' : aboutText(sleep.start)}
            detail={
              sleep.kind === 'night'
                ? 'przewidywany'
                : `ok. ${formatDurationMinutes(
                    Math.round(
                      (sleep.end - Math.max(sleep.start, now)) / (5 * MINUTE)
                    ) * 5
                  )}`
            }
          />
        ))}

      {!nightEntry && naps.length === 0 && upcoming.length === 0 ? (
        <Text style={styles.cardText}>
          Zapisz ostatni sen (np. minioną noc), a aplikacja policzy, kiedy
          będzie następny.
        </Text>
      ) : null}

      <Pressable
        style={styles.cardButton}
        onPress={onAddPast}
        accessibilityRole="button"
      >
        <Text style={styles.cardButtonText}>＋ Dodaj miniony sen</Text>
      </Pressable>
    </View>
  );
}

function PlanRow({
  title,
  time,
  detail,
  planned,
  onPress,
}: {
  title: string;
  time: string;
  detail: string;
  planned?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress} disabled={!onPress}>
      <View style={[styles.rowDot, planned && styles.rowDotPlanned]} />
      <View style={styles.rowTexts}>
        <Text style={[styles.rowTitle, planned && styles.rowPlanned]}>
          {title}
        </Text>
        <Text style={styles.rowTime}>{time}</Text>
      </View>
      <Text style={styles.rowDetail}>{detail}</Text>
      <Text style={styles.rowChevron}>{onPress ? '›' : ''}</Text>
    </Pressable>
  );
}

// ---------- Przebudzenia ----------

function WakeUps({
  plan,
  now,
  onAdd,
}: {
  plan: SleepPlan;
  now: number;
  onAdd: () => void;
}) {
  const nap = plan.current?.kind === 'nap' ? plan.current : null;
  const breaks = nap
    ? nap.wakeUps.map((wake) => ({ ...wake }))
    : plan.lastNight
      ? nightBreaks(plan.lastNight)
      : [];
  const total = breaks.reduce(
    (sum, item) => sum + ((item.end ?? now) - item.start) / MINUTE,
    0
  );

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>
        {nap ? 'Przebudzenia w drzemce' : 'Przebudzenia w nocy'}
      </Text>
      {breaks.length === 0 ? (
        <Text style={styles.cardText}>Brak zapisanych przebudzeń.</Text>
      ) : (
        <>
          <Text style={styles.cardText}>
            {breaks.length === 1
              ? `1 przebudzenie, ${formatDurationMinutes(total)}`
              : `Razem ${breaks.length}, ${formatDurationMinutes(total)} bez snu`}
          </Text>
          {breaks.map((item) => {
            const event = item.event;
            return (
              <PlanRow
                key={`${event?.id ?? 'gap'}-${item.start}`}
                title={`${clockText(item.start)} – ${
                  item.end === null ? 'trwa' : clockText(item.end)
                }`}
                time={event ? 'zaznaczone' : 'przerwa między zapisami snu'}
                detail={durationBetween(item.start, item.end ?? now)}
                onPress={
                  event
                    ? () =>
                        router.push(`/event-detail?id=${event.id}` as Href)
                    : undefined
                }
              />
            );
          })}
        </>
      )}
      <Pressable
        style={styles.cardButton}
        onPress={onAdd}
        accessibilityRole="button"
      >
        <Text style={styles.cardButtonText}>＋ Dodaj przebudzenie</Text>
      </Pressable>
    </View>
  );
}

// ---------- Przypomnienie ----------

function ReminderCard({ plan, now }: { plan: SleepPlan; now: number }) {
  const enabled = useLiveData(loadSleepReminderEnabled) ?? true;
  const reminder = enabled ? sleepReminder(plan, undefined) : null;
  const upcoming = reminder && reminder.at > now ? reminder : null;

  const toggle = async (value: boolean) => {
    // Bez zgody systemu przełącznik obiecywałby coś, co nie przyjdzie.
    if (value && !(await ensureNotificationSetup())) return;
    await saveSleepReminderEnabled(value);
  };

  return (
    <View style={styles.card}>
      <View style={styles.switchRow}>
        <Text style={[styles.cardTitle, styles.switchTitle]}>
          Przypomnienie przed snem
        </Text>
        <Switch
          value={enabled}
          onValueChange={(value) => void toggle(value)}
          trackColor={{ false: '#4A4A70', true: NightPalette.accentStrong }}
          thumbColor="#FFFFFF"
          accessibilityLabel="Przypomnienie 10 minut przed snem"
        />
      </View>
      <Text style={styles.cardText}>
        {upcoming
          ? `Następne o ${clockText(upcoming.at)}, 10 minut przed snem.`
          : 'Powiadomienie 10 minut przed przewidywaną drzemką i snem nocnym.'}
      </Text>
    </View>
  );
}

// ---------- Rytm dziecka ----------

function RhythmCard({ plan }: { plan: SleepPlan }) {
  const { rhythm } = plan;
  const about = (minutes: number) =>
    formatDurationMinutes(Math.round(minutes / 5) * 5);
  const naps = Math.round(rhythm.napsPerDay);

  const rows: [string, string][] = [
    ...(naps > 0
      ? ([
          ['Czuwa przed pierwszą drzemką', about(rhythm.windows.first)],
          ...(naps > 1
            ? [['Czuwa między drzemkami', about(rhythm.windows.middle)]]
            : []),
          ['Czuwa przed nocą', about(rhythm.windows.last)],
          ['Drzemki w ciągu dnia', `${naps}, po ${about(rhythm.napMinutes)}`],
        ] as [string, string][])
      : []),
    ['Zasypia na noc', aboutMinutesOfDay(rhythm.bedtime)],
    ['Budzi się rano', aboutMinutesOfDay(rhythm.morningWake)],
  ];

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Rytm dziecka</Text>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.round(rhythm.confidence * 100)}%` },
          ]}
        />
      </View>
      <Text style={styles.cardText}>
        {rhythm.daysLearned === 0
          ? 'Na razie to typowe wartości dla wieku. Z każdym zapisanym snem aplikacja uczy się rytmu Waszego dziecka.'
          : rhythm.confidence >= 1
            ? 'Rytm poznany z zapisów z ostatnich 3 tygodni. Nowsze dni liczą się bardziej.'
            : `Poznane dni: ${rhythm.daysLearned} z ${FULL_CONFIDENCE_DAYS}. Im więcej zapisanych snów, tym trafniejsze godziny.`}
      </Text>

      {rows.map(([label, value]) => (
        <View key={label} style={styles.factRow}>
          <Text style={styles.factLabel}>{label}</Text>
          <Text style={styles.factValue}>{value}</Text>
        </View>
      ))}

      {rhythm.ageMonths === null ? (
        <Pressable
          style={styles.cardButton}
          onPress={() => router.push('/edit-child' as Href)}
          accessibilityRole="button"
        >
          <Text style={styles.cardButtonText}>
            Uzupełnij datę urodzenia
          </Text>
        </Pressable>
      ) : null}
      <Text style={styles.disclaimer}>
        Godziny są podpowiedzią, nie poradą medyczną. Najważniejsze są oznaki
        zmęczenia dziecka.
      </Text>
    </View>
  );
}

// ---------- Dolny pasek ----------

/** Licznik z sekundami; od chwili stuknięcia, a nie od pełnej minuty. */
function Elapsed({ since, sleep }: { since: number; sleep: Sleep }) {
  const source =
    sleep.start === since
      ? sleep.event
      : sleep.wakeUps.find((wake) => wake.start === since)?.event;
  const created = source?.createdAt ? Date.parse(source.createdAt) : NaN;
  const from = created >= since && created - since < MINUTE ? created : since;
  const [seconds, setSeconds] = useState(() => secondsFrom(from));

  useEffect(() => {
    const timer = setInterval(() => setSeconds(secondsFrom(from)), 1000);
    return () => clearInterval(timer);
  }, [from]);

  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
  return (
    <Text style={styles.timer}>{hours > 0 ? `${hours}:${rest}` : rest}</Text>
  );
}

function secondsFrom(from: number): number {
  return Math.max(0, Math.floor((Date.now() - from) / 1000));
}

function DockButton({
  label,
  onPress,
  primary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[
        styles.dockButton,
        primary && styles.dockButtonPrimary,
        disabled && styles.dockButtonDisabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Text style={styles.dockButtonText}>{label}</Text>
    </Pressable>
  );
}

function DockLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      style={styles.dockLink}
      hitSlop={8}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Text style={styles.dockLinkText}>{label}</Text>
    </Pressable>
  );
}

// ---------- Okienko z godziną ----------

const SHEET_TITLES: Record<SheetMode, string> = {
  start: 'O której zasnęło?',
  end: 'O której się obudziło?',
  wake: 'Dodaj przebudzenie',
};

function TimeSheet({
  mode,
  busy,
  onClose,
  onSave,
}: {
  mode: SheetMode;
  busy: boolean;
  onClose: () => void;
  onSave: (from: Date, to: Date) => Promise<string | null>;
}) {
  const [from, setFrom] = useState(() => new Date());
  const [to, setTo] = useState(() => new Date());
  const [error, setError] = useState('');

  const save = async () => {
    const message = await onSave(from, to);
    if (message === null) onClose();
    else setError(message);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.sheetTitle}>{SHEET_TITLES[mode]}</Text>
          {mode !== 'end' ? (
            <TimeField
              label={mode === 'wake' ? 'Od' : 'Godzina'}
              value={from}
              onChange={setFrom}
            />
          ) : null}
          {mode !== 'start' ? (
            <TimeField
              label={mode === 'wake' ? 'Do' : 'Godzina'}
              value={to}
              onChange={setTo}
            />
          ) : null}
          {error ? <Text style={styles.sheetError}>{error}</Text> : null}
          <View style={styles.sheetButtons}>
            <Pressable style={styles.sheetCancel} onPress={onClose}>
              <Text style={styles.sheetCancelText}>Anuluj</Text>
            </Pressable>
            <Pressable
              style={styles.sheetSave}
              disabled={busy}
              onPress={() => void save()}
            >
              <Text style={styles.sheetSaveText}>
                {busy ? 'Zapisuję…' : 'Zapisz'}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: NightPalette.sky,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  back: {
    fontSize: 32,
    lineHeight: 34,
    width: 32,
    color: NightPalette.text,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: NightPalette.text,
  },
  headerSide: {
    width: 32,
  },
  content: {
    paddingHorizontal: 14,
    paddingBottom: 24,
  },
  ringLabel: {
    fontSize: 17,
    textAlign: 'center',
    color: NightPalette.textSecondary,
  },
  ringValue: {
    marginTop: 4,
    fontSize: 38,
    lineHeight: 46,
    fontWeight: '700',
    textAlign: 'center',
    color: NightPalette.text,
  },
  ringValueLong: {
    fontSize: 30,
  },
  ringHint: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
    color: NightPalette.textSecondary,
  },
  card: {
    marginTop: 14,
    padding: 16,
    borderRadius: 20,
    backgroundColor: NightPalette.cardSoft,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: NightPalette.text,
    marginBottom: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchTitle: {
    flex: 1,
    marginBottom: 0,
  },
  cardText: {
    fontSize: 14,
    lineHeight: 20,
    color: NightPalette.textSecondary,
  },
  cardButton: {
    marginTop: 12,
    minHeight: 46,
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: NightPalette.card,
  },
  cardButtonText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    color: NightPalette.accent,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: NightPalette.line,
  },
  rowDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 12,
    borderWidth: 2,
    borderColor: NightPalette.accent,
    backgroundColor: NightPalette.accent,
  },
  rowDotPlanned: {
    backgroundColor: 'transparent',
  },
  rowTexts: {
    flex: 1,
    paddingVertical: 8,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: NightPalette.text,
  },
  rowPlanned: {
    color: NightPalette.textSecondary,
  },
  rowTime: {
    marginTop: 2,
    fontSize: 13,
    color: NightPalette.textSecondary,
  },
  rowDetail: {
    fontSize: 14,
    fontWeight: '600',
    color: NightPalette.textSecondary,
  },
  rowChevron: {
    width: 16,
    fontSize: 18,
    textAlign: 'right',
    color: NightPalette.textSecondary,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: NightPalette.line,
  },
  factLabel: {
    flex: 1,
    fontSize: 14,
    color: NightPalette.textSecondary,
  },
  factValue: {
    fontSize: 14,
    fontWeight: '700',
    color: NightPalette.text,
  },
  disclaimer: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 17,
    color: NightPalette.textSecondary,
  },
  progressTrack: {
    height: 6,
    marginTop: 8,
    marginBottom: 10,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: NightPalette.accent,
  },
  dock: {
    paddingHorizontal: 16,
    paddingTop: 14,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: NightPalette.card,
  },
  dockRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  timer: {
    minWidth: 96,
    fontSize: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: NightPalette.text,
  },
  dockTarget: {
    flex: 1,
    fontSize: 14,
    textAlign: 'right',
    color: NightPalette.textSecondary,
  },
  dockButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  dockButton: {
    flex: 1,
    minHeight: 54,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: NightPalette.accent,
  },
  dockButtonPrimary: {
    borderColor: NightPalette.accentStrong,
    backgroundColor: NightPalette.accentStrong,
  },
  dockButtonDisabled: {
    opacity: 0.5,
  },
  dockButtonText: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    color: '#FFFFFF',
  },
  dockLink: {
    marginTop: 12,
  },
  dockLinkText: {
    fontSize: 14,
    textAlign: 'center',
    color: NightPalette.textSecondary,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(10, 10, 30, 0.6)',
  },
  sheet: {
    padding: 20,
    borderRadius: 22,
    backgroundColor: Palette.card,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Palette.text,
  },
  sheetError: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 19,
    color: '#B4321F',
  },
  sheetButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  sheetCancel: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  sheetCancelText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    color: Palette.textSecondary,
  },
  sheetSave: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: Palette.green,
  },
  sheetSaveText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    color: '#FFFFFF',
  },
});
