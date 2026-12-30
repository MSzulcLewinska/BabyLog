import { notifyDataChanged } from '@/lib/bus';
import type { SleepReminder } from '@/lib/sleep-text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const ENABLED_KEY = 'babylog_sleep_reminder';
const LAST_KEY = 'babylog_sleep_reminder_last';
const CHANNEL_ID = 'sleep';
/** Stały identyfikator — nowa godzina zastępuje poprzednią, zamiast się dublować. */
const NOTIFICATION_ID = 'babylog-next-sleep';
/** Mniejsza zmiana planu po wysłanym przypomnieniu nie wysyła drugiego. */
const REPEAT_GAP = 30 * 60_000;

/** Przypomnienia są domyślnie włączone. */
export async function loadSleepReminderEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(ENABLED_KEY)) !== 'off';
}

export async function saveSleepReminderEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(ENABLED_KEY, enabled ? 'on' : 'off');
  notifyDataChanged();
}

type LastReminder = { since: number; at: number };

async function loadLast(): Promise<LastReminder | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_KEY);
    return raw ? (JSON.parse(raw) as LastReminder) : null;
  } catch {
    return null;
  }
}

async function apply(reminder: SleepReminder | null): Promise<void> {
  const now = Date.now();

  if (!reminder) {
    await Notifications.cancelScheduledNotificationAsync(NOTIFICATION_ID);
    return;
  }

  const last = await loadLast();
  const sameAwakeTime = last?.since === reminder.since;

  if (reminder.at <= now) {
    // Android może dostarczyć powiadomienie kilka minut po czasie, więc tego
    // samego nie kasujemy. Kasujemy tylko stare, z nieaktualną godziną.
    if (!sameAwakeTime || last?.at !== reminder.at) {
      await Notifications.cancelScheduledNotificationAsync(NOTIFICATION_ID);
    }
    return;
  }

  const alreadyReminded =
    last !== null &&
    sameAwakeTime &&
    last.at <= now &&
    Math.abs(reminder.at - last.at) < REPEAT_GAP;
  if (alreadyReminded) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Pora snu',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 150],
      lightColor: '#A79FFF',
    });
  }

  await Notifications.scheduleNotificationAsync({
    identifier: NOTIFICATION_ID,
    content: { title: reminder.title, body: reminder.body },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(reminder.at),
      channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
    },
  });
  await AsyncStorage.setItem(
    LAST_KEY,
    JSON.stringify({ since: reminder.since, at: reminder.at })
  );
}

let queue: Promise<void> = Promise.resolve();

/** Ustawia, przesuwa albo odwołuje przypomnienie o najbliższym śnie. */
export function syncSleepReminder(reminder: SleepReminder | null): Promise<void> {
  queue = queue
    .then(() => apply(reminder))
    .catch(() => {
      // Brak zgody na powiadomienia albo platforma bez nich (web).
    });
  return queue;
}
