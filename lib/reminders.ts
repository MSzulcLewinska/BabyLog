import { parseDateKey } from '@/lib/dates';
import type { Plan } from '@/lib/types';
import * as Notifications from 'expo-notifications';
import { Alert, Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const CHANNEL_ID = 'reminders';

export function planDateTime(plan: Plan): Date {
  const base = parseDateKey(plan.date);
  const [hours, minutes] = plan.time.split(':').map(Number);
  base.setHours(hours || 0, minutes || 0, 0, 0);
  return base;
}

export function reminderDate(plan: Plan): Date | null {
  if (plan.reminderKind === 'custom') {
    if (!plan.reminderTime) return null;

    const [hours, minutes] = plan.reminderTime.split(':').map(Number);
    const when = parseDateKey(plan.date);
    when.setHours(hours || 0, minutes || 0, 0, 0);
    return when;
  }

  const eventTime = planDateTime(plan);
  return new Date(eventTime.getTime() - (plan.minutesBefore ?? 30) * 60000);
}

/** Wszystkie godziny przypomnień planu — może być ich więcej niż jedna. */
export function reminderDates(plan: Plan): Date[] {
  if (plan.reminders?.length) {
    return plan.reminders
      .map((reminder) => {
        const [hours, minutes] = reminder.time.split(':').map(Number);
        const when = parseDateKey(plan.date);
        when.setHours(hours || 0, minutes || 0, 0, 0);
        return when;
      })
      .sort((a, b) => a.getTime() - b.getTime());
  }

  const single = reminderDate(plan);
  return single ? [single] : [];
}

export function describeReminder(plan: Plan): string {
  if (plan.reminders?.length) {
    return plan.reminders
      .map((reminder) =>
        reminder.subject?.trim()
          ? `${reminder.time} — ${reminder.subject.trim()}`
          : reminder.time
      )
      .join(', ');
  }

  if (plan.reminderKind === 'custom') {
    return `Przypomnienie o ${plan.reminderTime}`;
  }
  return `${plan.minutesBefore} min przed (o ${plan.reminderTime})`;
}

export async function ensureNotificationSetup(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Przypomnienia',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#34C759',
    });
  }

  const settings = await Notifications.requestPermissionsAsync();

  if (!settings.granted) {
    Alert.alert(
      'Brak zgody na powiadomienia',
      'Włącz powiadomienia dla BabyLog w ustawieniach telefonu, aby otrzymywać przypomnienia.'
    );
    return false;
  }

  return true;
}

export async function schedulePlanReminder(plan: Plan): Promise<string | null> {
  const dates = reminderDates(plan).filter(
    (when) => when.getTime() > Date.now()
  );

  if (dates.length === 0) return null;

  let firstId: string | null = null;

  for (const when of dates) {
    const subject = plan.reminders?.length
      ? plan.reminders.find((reminder) => {
          const [h, m] = reminder.time.split(':').map(Number);
          const candidate = parseDateKey(plan.date);
          candidate.setHours(h || 0, m || 0, 0, 0);
          return candidate.getTime() === when.getTime();
        })?.subject
      : undefined;

    const title = subject?.trim() || plan.title;

    const body = plan.note?.trim()
      ? `${plan.title} o ${plan.time} — ${plan.note.trim()}`
      : `${plan.title} o ${plan.time}`;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `${plan.icon} ${title}`,
        body,
        data: { planId: plan.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    });

    firstId ??= id;
  }

  return firstId;
}

export async function cancelPlanReminder(plan: Plan): Promise<void> {
  // Plan może mieć kilka przypomnień, więc szukamy wszystkich
  // zaplanowanych powiadomień z tym samym planId.
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const mine = scheduled.filter(
    (item) => item.content.data?.planId === plan.id
  );

  for (const item of mine) {
    await Notifications.cancelScheduledNotificationAsync(item.identifier);
  }

  if (mine.length === 0 && plan.notificationId) {
    await Notifications.cancelScheduledNotificationAsync(plan.notificationId);
  }
}
