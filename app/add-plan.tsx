import { BackHeader } from '@/components/back-header';
import { DateField } from '@/components/date-field';
import { FormField } from '@/components/form-field';
import { PrimaryButton } from '@/components/primary-button';
import { TimeField } from '@/components/time-field';
import KeyboardAwareForm from '@/components/KeyboardAwareForm';
import { Palette } from '@/constants/theme';
import { useLiveData } from '@/hooks/use-live-data';
import { formatTime, toDateKey } from '@/lib/dates';
import {
  ensureNotificationSetup,
  reminderDates,
  schedulePlanReminder,
} from '@/lib/reminders';
import { addPlan, loadActivities, newId, setLocalNotifId } from '@/lib/storage';
import type { Activity, Plan, PlanReminder, RepeatKind } from '@/lib/types';
import { loadSession } from '@/lib/supabase';
import { notifyOtherMembers } from '@/lib/notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const MAX_REPEAT_DAYS = 30;
const MAX_OCCURRENCES = 60;

const WEEKDAYS = [
  { short: 'Pn', label: 'Poniedziałek' },
  { short: 'Wt', label: 'Wtorek' },
  { short: 'Śr', label: 'Środa' },
  { short: 'Czw', label: 'Czwartek' },
  { short: 'Pt', label: 'Piątek' },
  { short: 'Sob', label: 'Sobota' },
  { short: 'Nd', label: 'Niedziela' },
];

const REPEAT_OPTIONS: {
  value: RepeatKind;
  label: string;
  hint: string;
}[] = [
  { value: 'once', label: 'Jednorazowo', hint: 'Tylko w wybranym dniu' },
  { value: 'daily', label: 'Raz dziennie', hint: 'Codziennie do wybranego dnia' },
  {
    value: 'alternating',
    label: 'Co drugi dzień',
    hint: 'Pon, śr, pt… lub wt, czw, sob…',
  },
];

function nextFullHour(): Date {
  const now = new Date();
  now.setHours(now.getHours() + 1, 0, 0, 0);
  return now;
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  next.setHours(0, 0, 0, 0);
  return next;
}

function newReminder(): PlanReminder {
  const when = new Date();
  when.setHours(when.getHours() + 1, 0, 0, 0);
  return { time: formatTime(when), subject: '' };
}

export default function AddPlanScreen() {
  const activities = useLiveData(loadActivities);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(
    null
  );
  const [date, setDate] = useState(new Date());
  const [time, setTime] = useState(nextFullHour());
  const [secondTime, setSecondTime] = useState<Date | null>(null);
  const [repeatKind, setRepeatKind] = useState<RepeatKind>('once');
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [repeatUntil, setRepeatUntil] = useState<Date | null>(null);
  const [note, setNote] = useState('');

  const [reminders, setReminders] = useState<PlanReminder[]>([newReminder()]);
  const [saving, setSaving] = useState(false);

  const isRepeating = repeatKind !== 'once';

  useEffect(() => {
    setSelectedActivity((current) => current ?? (activities ?? [])[0] ?? null);
  }, [activities]);

  const addReminder = () =>
    setReminders((current) => [...current, newReminder()]);

  const removeReminder = (index: number) =>
    setReminders((current) =>
      current.length === 1
        ? current
        : current.filter((_, i) => i !== index)
    );

  const updateReminder = (index: number, patch: Partial<PlanReminder>) =>
    setReminders((current) =>
      current.map((reminder, i) =>
        i === index ? { ...reminder, ...patch } : reminder
      )
    );

  const toggleWeekday = (day: number) =>
    setWeekdays((current) =>
      current.includes(day)
        ? current.filter((value) => value !== day)
        : [...current, day].sort((a, b) => a - b)
    );

  const handleSave = async () => {
    if (saving) return;
    if (!selectedActivity) return;

    if (isRepeating && !repeatUntil) {
      Alert.alert(
        'Wybierz datę końcową',
        'Określ, do kiedy przypomnienie ma się powtarzać.'
      );
      return;
    }

    if (weekdays.length > 0 && !isRepeating) {
      Alert.alert(
        'Wybierz powtarzanie',
        'Dni tygodnia działają tylko przy powtarzaniu.'
      );
      return;
    }

    if (secondTime && formatTime(secondTime) === formatTime(time)) {
      Alert.alert(
        'Ta sama godzina',
        'Druga godzina musi różnić się od pierwszej.'
      );
      return;
    }

    const reminderTimes = reminders.map((reminder) => reminder.time);
    if (new Set(reminderTimes).size !== reminderTimes.length) {
      Alert.alert(
        'Powtórzona godzina',
        'Dwa przypomnienia nie mogą mieć tej samej godziny.'
      );
      return;
    }

    const times = secondTime
      ? [formatTime(time), formatTime(secondTime)]
      : [formatTime(time)];

    // Zamiast skomplikowanych reguł powtarzania tworzymy po jednym planie
    // na każde wystąpienie — działa to zgodnie z resztą aplikacji
    // (powiadomienia, lista planów, edycja, usuwanie).
    const occurrences: { date: Date; time: string }[] = [];

    if (isRepeating && repeatUntil) {
      const end = new Date(repeatUntil);
      end.setHours(0, 0, 0, 0);
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);

      if (end.getTime() < start.getTime()) {
        Alert.alert(
          'Zła data',
          'Data końcowa nie może być wcześniejsza niż data pierwszego przypomnienia.'
        );
        return;
      }

      const dayCount = Math.min(
        Math.round((end.getTime() - start.getTime()) / 86400000) + 1,
        MAX_REPEAT_DAYS
      );

      for (let day = 0; day < dayCount; day += 1) {
        const current = addDays(start, day);

        if (weekdays.length > 0 && !weekdays.includes(current.getDay())) {
          continue;
        }

        if (repeatKind === 'alternating' && day % 2 === 1) {
          continue;
        }

        for (const timeValue of times) {
          if (occurrences.length >= MAX_OCCURRENCES) break;
          occurrences.push({ date: current, time: timeValue });
        }
      }
    } else {
      occurrences.push({ date, time: times[0] });
      if (secondTime) occurrences.push({ date, time: times[1] });
    }

    if (occurrences.length === 0) {
      Alert.alert(
        'Brak wystąpień',
        'W wybranym zakresie nie ma żadnego dnia pasującego do reguł.'
      );
      return;
    }

    const isSeries = isRepeating || Boolean(secondTime);
    const seriesId = isSeries ? newId() : undefined;
    const seriesTime = times.join(', ');

    const buildPlan = (occurrence: {
      date: Date;
      time: string;
    }): Plan => ({
      id: newId(),
      activityId: selectedActivity.id,
      title: selectedActivity.name,
      icon: selectedActivity.icon,
      color: selectedActivity.color,
      date: toDateKey(occurrence.date),
      time: occurrence.time,
      note: note.trim() || undefined,
      reminderKind: 'custom',
      reminders: reminders.map((reminder) => ({
        time: reminder.time,
        subject: reminder.subject?.trim() || undefined,
      })),
      seriesId,
      seriesTime,
      repeatKind,
      weekdays: weekdays.length > 0 ? weekdays : undefined,
    });

    const plans = occurrences.map(buildPlan);
    const upcoming = plans.filter(
      (item) => reminderDates(item).some((when) => when.getTime() > Date.now())
    );

    if (upcoming.length === 0) {
      Alert.alert(
        'Godzina z przeszłości',
        'Wybrane godziny przypomnień już minęły. Wybierz późniejsze.'
      );
      return;
    }

    setSaving(true);
    try {
      const granted = await ensureNotificationSetup();

      if (!granted) return;

      for (const item of upcoming) {
        const notificationId = await schedulePlanReminder(item);
        if (notificationId) {
          await setLocalNotifId(item.id, notificationId);
        }
        await addPlan(item);
      }

      const session = await loadSession();
      if (session) {
        void notifyOtherMembers(plans[0], session.deviceId);
      }

      const summary = upcoming
        .map((item) => `${item.date} ${item.time}`)
        .slice(0, 3)
        .join(', ');

      const reminderSummary = reminders
        .map((reminder) =>
          reminder.subject?.trim()
            ? `${reminder.time} — ${reminder.subject.trim()}`
            : reminder.time
        )
        .join(', ');

      Alert.alert(
        'Zaplanowano',
        upcoming.length === 1
          ? `${plans[0].icon} ${plans[0].title} — ${summary}. Przypomnienia: ${reminderSummary}`
          : `${plans[0].icon} ${plans[0].title} — ${upcoming.length} wystąpień (${summary}${
              upcoming.length > 3 ? '…' : ''
            }). Przypomnienia: ${reminderSummary}`,
        [{ text: 'OK', onPress: () => router.back() }]
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <BackHeader title="Zaplanuj i przypomnij" />
      <KeyboardAwareForm contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.content}>
          <Text style={styles.sectionLabel}>Czynność</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chips}
          >
              {(activities ?? []).map((activity, index) => {
                const selected = selectedActivity?.id === activity.id;
              return (
                <Pressable
                  key={`${activity.id}-${index}`}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setSelectedActivity(activity)}
                >
                  <Text style={styles.chipIcon}>{activity.icon}</Text>
                  <Text
                    style={[
                      styles.chipLabel,
                      selected && styles.chipLabelSelected,
                    ]}
                  >
                    {activity.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <DateField label="Data" value={date} onChange={setDate} />

          <TimeField value={time} onChange={setTime} />

          <Pressable
            style={styles.repeatToggle}
            onPress={() => setSecondTime(secondTime ? null : nextFullHour())}
          >
            <View
              style={[styles.radio, secondTime && styles.radioSelected]}
            >
              {secondTime ? <Text style={styles.check}>✓</Text> : null}
            </View>
            <View style={styles.optionTexts}>
              <Text style={styles.optionLabel}>Druga godzina tego samego dnia</Text>
              <Text style={styles.optionHint}>
                Np. lek rano i wieczorem (2 razy dziennie)
              </Text>
            </View>
          </Pressable>

          {secondTime && (
            <TimeField
              label="Druga godzina"
              value={secondTime}
              onChange={setSecondTime}
            />
          )}

          <Text style={styles.sectionLabel}>Powtarzanie</Text>
          <View style={styles.options}>
            {REPEAT_OPTIONS.map((option, index) => {
              const selected = repeatKind === option.value;
              return (
                <Pressable
                  key={`${option.value}-${index}`}
                  style={[
                    styles.option,
                    index < REPEAT_OPTIONS.length - 1 && styles.optionDivider,
                  ]}
                  onPress={() => setRepeatKind(option.value)}
                >
                  <View style={styles.optionHeader}>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected && <Text style={styles.check}>✓</Text>}
                    </View>
                    <View style={styles.optionTexts}>
                      <Text style={styles.optionLabel}>{option.label}</Text>
                      <Text style={styles.optionHint}>{option.hint}</Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {isRepeating && (
            <DateField
              label="Powtarzaj do dnia"
              value={repeatUntil ?? date}
              onChange={setRepeatUntil}
              minimumDate={date}
              maximumDate={addDays(date, MAX_REPEAT_DAYS)}
            />
          )}

          <Text style={styles.sectionLabel}>Dni tygodnia</Text>
          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((day, index) => {
              // Date.getDay(): 0 = niedziela, 1 = poniedziałek…
              const dayNumber = (index + 1) % 7;
              const active = weekdays.includes(dayNumber);
              return (
                <Pressable
                  key={`${day.short}-${index}`}
                  style={[styles.weekday, active && styles.weekdayActive]}
                  onPress={() => toggleWeekday(dayNumber)}
                >
                  <Text
                    style={[
                      styles.weekdayText,
                      active && styles.weekdayTextActive,
                    ]}
                  >
                    {day.short}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.weekdayHint}>
            {weekdays.length === 0
              ? isRepeating
                ? 'Bez zaznaczenia: każdy dzień w zakresie.'
                : 'Zaznacz dni tylko przy powtarzaniu.'
              : weekdays
                  .map(
                    (dayNumber) =>
                      WEEKDAYS[(dayNumber + 6) % 7].label
                  )
                  .join(', ')}
          </Text>

          <FormField
            label="Notatka do planu (opcjonalnie)"
            value={note}
            onChangeText={setNote}
            placeholder="np. butelka 150 ml"
            multiline
          />

          <Text style={styles.sectionLabel}>Przypomnienia</Text>

          {reminders.map((reminder, index) => (
            <View key={`reminder-${index}`} style={styles.reminderCard}>
              <View style={styles.reminderHeader}>
                <Text style={styles.reminderTitle}>
                  Przypomnienie {index + 1}
                </Text>
                {reminders.length > 1 && (
                  <Pressable
                    onPress={() => removeReminder(index)}
                    hitSlop={8}
                  >
                    <Text style={styles.reminderRemove}>Usuń</Text>
                  </Pressable>
                )}
              </View>
              <TimeField
                value={new Date(`1970-01-01T${reminder.time}:00`)}
                onChange={(value) =>
                  updateReminder(index, { time: formatTime(value) })
                }
              />
              <FormField
                label="Czego dotyczy (opcjonalnie)"
                value={reminder.subject}
                onChangeText={(text) => updateReminder(index, { subject: text })}
                placeholder="np. Zagotuj wodę i odmierz"
              />
            </View>
          ))}

          <PrimaryButton
            label="Dodać kolejne przypomnienie?"
            variant="secondary"
            onPress={addReminder}
          />

          <PrimaryButton
            label={saving ? 'Planowanie...' : 'Zaplanuj'}
            onPress={() => void handleSave()}
            style={styles.saveButton}
          />
        </View>
      </KeyboardAwareForm>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  content: {
    paddingHorizontal: 20,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 20,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  chips: {
    gap: 8,
    paddingRight: 12,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
  },
  chipSelected: {
    backgroundColor: Palette.greenSoft,
    borderColor: Palette.green,
  },
  chipIcon: {
    fontSize: 16,
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  chipLabelSelected: {
    color: Palette.greenDark,
    fontWeight: '700',
  },
  options: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
  },
  option: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F0',
  },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    backgroundColor: Palette.green,
    borderColor: Palette.green,
  },
  check: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  optionTexts: {
    flex: 1,
    marginLeft: 12,
  },
  optionLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: Palette.text,
  },
  optionHint: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  weekdayRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
  },
  weekday: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  weekdayActive: {
    backgroundColor: Palette.green,
    borderColor: Palette.green,
  },
  weekdayText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  weekdayTextActive: {
    color: '#FFFFFF',
  },
  weekdayHint: {
    fontSize: 12,
    color: Palette.textMuted,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  reminderCard: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 14,
    marginBottom: 12,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  reminderTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.text,
  },
  reminderRemove: {
    fontSize: 14,
    color: Palette.greenDark,
  },
  repeatToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 16,
  },
  saveButton: {
    marginTop: 16,
  },
});
