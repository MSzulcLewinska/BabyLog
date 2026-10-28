import KeyboardAwareForm from '@/components/KeyboardAwareForm';
import { BackHeader } from '@/components/back-header';
import { FormField } from '@/components/form-field';
import { DateField } from '@/components/date-field';
import { FormHero } from '@/components/form-hero';
import { PrimaryButton } from '@/components/primary-button';
import { TimeField } from '@/components/time-field';
import { Palette } from '@/constants/theme';
import { useLiveData } from '@/hooks/use-live-data';
import { formatDurationMinutes, formatTime, minutesBetweenTimes, toDateKey } from '@/lib/dates';
import {
  addEvent,
  loadActivities,
  loadChild,
  loadEvents,
  loadUser,
  newId,
  removeEvent,
  updateEvent,
} from '@/lib/storage';
import type { Activity, EventKind } from '@/lib/types';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

type FeverMed = 'ibuprofen' | 'paracetamol';

const FEVER_MEDICATIONS: { id: FeverMed; label: string; icon: string }[] = [
  { id: 'ibuprofen', label: 'Ibuprofen', icon: '💊' },
  { id: 'paracetamol', label: 'Paracetamol', icon: '💊' },
];

const DROP_OPTIONS = [
  { id: 'vitamin-d', label: 'Witamina D' },
  { id: 'vitamin-c', label: 'Witamina C' },
  { id: 'colic', label: 'Krople na kolkę' },
  { id: 'other', label: 'Inne' },
];

const QUICK_PICKS: { id: string; name: string; icon: string; kind: EventKind }[] = [
  { id: 'milk', name: 'Mleko', icon: '🍼', kind: 'milk' },
  { id: 'poop', name: 'Kupa', icon: '💩', kind: 'poop' },
  { id: 'drops', name: 'Krople', icon: '💧', kind: 'drops' },
  { id: 'meal', name: 'Posiłek', icon: '🍽️', kind: 'meal' },
  { id: 'sleep', name: 'Sen', icon: '😴', kind: 'custom' },
  { id: 'temperature', name: 'Temperatura', icon: '🌡️', kind: 'custom' },
];

const FALLBACK: Record<EventKind, Pick<Activity, 'name' | 'icon' | 'unit' | 'color'>> = {
  milk: { name: 'Mleko', icon: '🍼', unit: 'ml', color: Palette.green },
  poop: { name: 'Kupa', icon: '💩', color: '#C4A35A' },
  drops: { name: 'Krople / witaminy', icon: '💧', color: '#3B82F6' },
  meal: { name: 'Posiłek', icon: '🍽️', color: '#F59E0B' },
  custom: { name: 'Czynność', icon: '✨', color: Palette.green },
};

export default function LogScreen() {
  const params = useLocalSearchParams<{
    kind?: string;
    activityId?: string;
    dropKind?: string;
    eventId?: string;
    date?: string;
  }>();

  const kind = (params.kind as EventKind) || 'milk';
  const liveActivities = useLiveData(loadActivities);
  const liveEvents = useLiveData(loadEvents);
  // Gdy wchodzimy z kalendarza / z listy czynności bez konkretnego `kind`,
  // nie zakładamy „mleka" — dajemy wybór czynności.
  const needsKindChoice =
    !params.eventId && !params.kind && !params.activityId;
  const [time, setTime] = useState(new Date());
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [eventDate, setEventDate] = useState<Date>(() => {
    if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      const [y, m, d] = params.date.split('-').map(Number);
      return new Date(y, (m ?? 1) - 1, d);
    }
    return new Date();
  });
  // useState czyta params.date tylko przy pierwszym renderze. Przy powrocie
  // do tego ekranu z innego dnia (albo po zmianie trasy) trzeba datę
  // przeliczyć, inaczej wpis trafi do dnia, w którym weszliśmy.
  useEffect(() => {
    if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      const [y, m, d] = params.date.split('-').map(Number);
      setEventDate(new Date(y, (m ?? 1) - 1, d));
    }
  }, [params.date]);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [dropKind, setDropKind] = useState(params.dropKind || 'vitamin-d');
  const [feverMed, setFeverMed] = useState<FeverMed | null>(null);

  const editingEvent = useMemo(
    () =>
      params.eventId
        ? (liveEvents ?? []).find((event) => event.id === params.eventId) ??
          null
        : null,
    [liveEvents, params.eventId]
  );

  useEffect(() => {
    if (!editingEvent) return;
    setTime((() => {
      const [hours, minutes] = editingEvent.time.split(':').map(Number);
      const d = new Date();
      d.setHours(hours ?? 0, minutes ?? 0, 0, 0);
      return d;
    })());
    setAmount(editingEvent.amount ?? '');
    setNotes(editingEvent.notes ?? '');
    if (editingEvent.dropKind) setDropKind(editingEvent.dropKind);
    if (editingEvent.feverMedication) {
      setFeverMed(editingEvent.feverMedication as FeverMed);
    }
    if (editingEvent.endTime) {
      const [hours, minutes] = editingEvent.endTime.split(':').map(Number);
      const d = new Date();
      d.setHours(hours ?? 0, minutes ?? 0, 0, 0);
      setEndTime(d);
    }
  }, [editingEvent]);

  const isTemperature = params.activityId === 'temperature';
  const isSleep = params.activityId === 'sleep';

  const activity = useMemo(
    () =>
      (liveActivities ?? []).find((item) => item.id === params.activityId) ??
      null,
    [liveActivities, params.activityId]
  );

  const meta = activity ?? { ...FALLBACK[kind], id: kind, builtin: true, kind };

  const title = useMemo(() => {
    if (editingEvent) return `Edytuj: ${editingEvent.title}`;
    if (needsKindChoice) return 'Dodaj wpis';
    if (kind === 'milk') return 'Dodaj mleko';
    if (kind === 'poop') return 'Dodaj kupę';
    if (kind === 'drops') return 'Dodaj krople / witaminy';
    return `Dodaj: ${meta.name}`;
  }, [editingEvent, kind, meta.name, needsKindChoice]);

  const switchActivity = (next: { id: string; kind?: EventKind }) => {
    const query: string[] = [];
    if (params.date) query.push(`date=${params.date}`);
    query.push(`activityId=${encodeURIComponent(next.id)}`);
    router.replace(`/log?${query.join('&')}` as Href);
  };

  const save = async () => {
    if (kind === 'milk' && !amount.trim()) {
      Alert.alert('Podaj ilość', 'Wpisz ilość mleka w ml.');
      return;
    }

    if (!isSleep && kind === 'custom' && meta.unit && !amount.trim()) {
      Alert.alert('Podaj wartość', `Wpisz wartość w ${meta.unit}.`);
      return;
    }

    if (isSleep && !endTime) {
      Alert.alert(
        'Podaj godzinę zakończenia',
        'Wybierz, do której godziny dziecko spało.'
      );
      return;
    }

    const sleepMinutes =
      isSleep && endTime
        ? minutesBetweenTimes(formatTime(time), formatTime(endTime))
        : null;
    const amountForSave =
      isSleep && sleepMinutes !== null
        ? String(sleepMinutes)
        : amount.trim() || undefined;

    const selectedDrop = DROP_OPTIONS.find((item) => item.id === dropKind);
    const titleForEvent =
      kind === 'drops' ? selectedDrop?.label ?? 'Krople' : meta.name;

    try {
      const [user, childProfile] = await Promise.all([
        loadUser(),
        loadChild(),
      ]);
      const author =
        user?.name?.trim() ||
        childProfile?.members.find((member) => member.role === 'owner')
          ?.name ||
        undefined;

      if (editingEvent) {
        await updateEvent({
          ...editingEvent,
          title: titleForEvent,
          icon: meta.icon,
          color: meta.color,
          time: formatTime(time),
          endTime: isSleep && endTime ? formatTime(endTime) : undefined,
          amount: amountForSave,
          unit: isSleep ? 'min' : kind === 'drops' || kind === 'poop' ? undefined : meta.unit,
          notes: notes.trim() || undefined,
          dropKind: kind === 'drops' ? dropKind : undefined,
          feverMedication: isTemperature && feverMed ? feverMed : undefined,
        });
      } else {
        await addEvent({
          id: newId(),
          kind,
          activityId: meta.id,
          title: titleForEvent,
          icon: meta.icon,
          color: meta.color,
          time: formatTime(time),
          date: toDateKey(eventDate),
          endTime: isSleep && endTime ? formatTime(endTime) : undefined,
          amount: amountForSave,
          unit: isSleep ? 'min' : kind === 'drops' || kind === 'poop' ? undefined : meta.unit,
          notes: notes.trim() || undefined,
          dropKind: kind === 'drops' ? dropKind : undefined,
          feverMedication: isTemperature && feverMed ? feverMed : undefined,
          author,
        });
      }

      Alert.alert('Zapisano', titleForEvent, [
        {
          text: 'OK',
          onPress: () =>
            editingEvent
              ? router.back()
              : router.navigate('/(tabs)' as Href),
        },
      ]);
    } catch {
      Alert.alert('Błąd zapisu', 'Nie udało się zapisać zdarzenia.');
    }
  };

  return (
    <View style={styles.screen}>
      <BackHeader title={title} />
      <KeyboardAwareForm>
        <View style={styles.content}>
          {needsKindChoice ? (
            <>
              <Text style={styles.pickLabel}>Co chcesz zapisać?</Text>
              <View style={styles.pickGrid}>
                {QUICK_PICKS.map((pick) => (
                  <Pressable
                    key={pick.id}
                    style={styles.pickItem}
                    onPress={() => switchActivity(pick)}
                    android_ripple={{ color: Palette.greenMuted }}
                  >
                    <Text style={styles.pickIcon}>{pick.icon}</Text>
                    <Text style={styles.pickName}>{pick.name}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.pickHint}>
                Możesz też wybrać dowolną czynność z listy:
              </Text>
              <View style={styles.options}>
                {(liveActivities ?? []).map((item, index) => (
                  <Pressable
                    key={`${item.id}-${index}`}
                    style={styles.option}
                    onPress={() => switchActivity(item)}
                  >
                    <Text style={styles.optionIcon}>{item.icon}</Text>
                    <Text style={styles.optionLabel}>{item.name}</Text>
                    <Text style={styles.chevron}>›</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                style={styles.manageLink}
                onPress={() => router.push('/activities' as Href)}
              >
                <Text style={styles.manageLinkText}>Zarządzaj czynnościami</Text>
              </Pressable>
            </>
          ) : (
            <>
          <FormHero icon={meta.icon} />

          {kind === 'drops' && (
            <View style={styles.options}>
              {DROP_OPTIONS.map((option) => {
                const selected = dropKind === option.id;
                return (
                  <Pressable
                    key={option.id}
                    style={[styles.option, selected && styles.optionSelected]}
                    onPress={() => setDropKind(option.id)}
                  >
                    <Text style={styles.optionLabel}>{option.label}</Text>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected ? <Text style={styles.check}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          <DateField
            label="Data wpisu"
            value={eventDate}
            onChange={setEventDate}
            maximumDate={new Date()}
          />

          {isSleep ? (
            <View style={styles.sleepSection}>
              <TimeField label="Od" value={time} onChange={setTime} />
              <TimeField label="Do" value={endTime ?? time} onChange={setEndTime} />
              {endTime && (
                <View style={styles.sleepSummary}>
                  <Text style={styles.sleepSummaryText}>
                    💤 Czas snu:{' '}
                    {formatDurationMinutes(
                      minutesBetweenTimes(formatTime(time), formatTime(endTime))
                    )}
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <TimeField value={time} onChange={setTime} />
          )}

          {isTemperature && (
            <View style={styles.feverSection}>
              <Text style={styles.feverLabel}>Podany lek</Text>
              <View style={styles.feverOptions}>
                {FEVER_MEDICATIONS.map((med) => {
                  const selected = feverMed === med.id;
                  return (
                    <Pressable
                      key={med.id}
                      style={[styles.feverOption, selected && styles.feverOptionSelected]}
                      onPress={() => setFeverMed(selected ? null : med.id)}
                    >
                      <Text style={styles.feverOptionIcon}>{med.icon}</Text>
                      <Text style={[styles.feverOptionLabel, selected && styles.feverOptionLabelSelected]}>
                        {med.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {(kind === 'milk' || (kind === 'custom' && meta.unit && !isSleep)) && (
            <FormField
              label={meta.unit ? `Ilość (${meta.unit})` : 'Wartość'}
              placeholder={meta.unit === 'ml' ? 'np. 120' : 'np. 36.6'}
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />
          )}

          <FormField
            label="Notatka (opcjonalnie)"
            placeholder="Dodaj notatkę"
            multiline
            value={notes}
            onChangeText={setNotes}
          />

          <PrimaryButton label="ZAPISZ" onPress={save} />

          {editingEvent && (
            <Pressable
              style={styles.deleteButton}
              onPress={() => {
                Alert.alert(
                  'Usunąć wpis?',
                  `„${editingEvent.title}" zostanie trwale usunięty.`,
                  [
                    { text: 'Anuluj', style: 'cancel' },
                    {
                      text: 'Usuń',
                      style: 'destructive',
                      onPress: () => {
                        void (async () => {
                          try {
                            await removeEvent(editingEvent.id);
                            router.back();
                          } catch {
                            Alert.alert(
                              'Błąd',
                              'Nie udało się usunąć wpisu.'
                            );
                          }
                        })();
                      },
                    },
                  ]
                );
              }}
            >
              <Text style={styles.deleteButtonText}>Usuń ten wpis</Text>
            </Pressable>
          )}

          <Pressable
            style={styles.manageLink}
            onPress={() => router.push('/activities' as Href)}
          >
            <Text style={styles.manageLinkText}>Zarządzaj czynnościami</Text>
          </Pressable>
            </>
          )}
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
    paddingBottom: 40,
  },
  options: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.border,
    marginTop: 8,
  },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F0',
  },
  optionSelected: {
    backgroundColor: Palette.greenSoft,
  },
  optionLabel: {
    flex: 1,
    fontSize: 16,
    color: Palette.text,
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
  manageLink: {
    alignItems: 'center',
    marginTop: 18,
  },
  pickLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 12,
  },
  pickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  pickItem: {
    width: '31%',
    minHeight: 88,
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  pickIcon: {
    fontSize: 26,
    marginBottom: 6,
  },
  pickName: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.text,
    textAlign: 'center',
  },
  pickHint: {
    fontSize: 13,
    color: Palette.textMuted,
    marginBottom: 8,
  },
  optionIcon: {
    fontSize: 18,
    marginRight: 12,
  },
  chevron: {
    fontSize: 18,
    color: Palette.textMuted,
  },
  deleteButton: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E4B4B4',
  },
  deleteButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#B4321F',
  },
  manageLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.greenDark,
  },
  feverSection: {
    marginTop: 12,
  },
  feverLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.text,
    marginBottom: 8,
  },
  feverOptions: {
    flexDirection: 'row',
    gap: 10,
  },
  feverOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.card,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: Palette.border,
    paddingVertical: 14,
    paddingHorizontal: 10,
    gap: 8,
  },
  feverOptionSelected: {
    borderColor: Palette.green,
    backgroundColor: Palette.greenSoft,
  },
  feverOptionIcon: {
    fontSize: 18,
  },
  feverOptionLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.text,
  },
  feverOptionLabelSelected: {
    color: Palette.greenDark,
  },
  sleepSection: {
    marginTop: 8,
  },
  sleepSummary: {
    backgroundColor: Palette.greenSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.greenMuted,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 12,
    alignItems: 'center',
  },
  sleepSummaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.greenDark,
  },
});
