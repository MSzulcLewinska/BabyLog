import { formatTime, toDateKey } from '@/lib/dates';
import {
  SLEEP_ACTIVITY_ID,
  WAKE_UP_ACTIVITY_ID,
  type Sleep,
  type WakeUp,
} from '@/lib/sleep';
import {
  addEvent,
  loadChild,
  loadUser,
  newId,
  removeEvent,
  updateEvent,
} from '@/lib/storage';
import type { LogEvent } from '@/lib/types';

// Sen i przebudzenia to zwykłe wpisy w dzienniku. Trwający nie ma jeszcze
// `endTime`, dzięki czemu drugi rodzic od razu widzi, że dziecko śpi.

const MINUTE = 60_000;

function toMinute(ms: number): number {
  return Math.floor(ms / MINUTE) * MINUTE;
}

async function currentAuthor(): Promise<string | undefined> {
  const [user, child] = await Promise.all([loadUser(), loadChild()]);
  return (
    user?.name?.trim() ||
    child?.members.find((member) => member.role === 'owner')?.name ||
    undefined
  );
}

function withEnd(event: LogEvent, start: number, end: number): LogEvent {
  return {
    ...event,
    endTime: formatTime(new Date(end)),
    amount: String(Math.round((end - start) / MINUTE)),
    unit: 'min',
  };
}

async function newEntry(
  base: Pick<LogEvent, 'activityId' | 'title' | 'icon' | 'color'>,
  start: number
): Promise<LogEvent> {
  const date = new Date(start);
  return {
    ...base,
    id: newId(),
    kind: 'custom',
    time: formatTime(date),
    date: toDateKey(date),
    author: await currentAuthor(),
    createdAt: new Date().toISOString(),
  };
}

export async function startSleep(startedAt: number): Promise<void> {
  const start = toMinute(startedAt);
  await addEvent(
    await newEntry(
      {
        activityId: SLEEP_ACTIVITY_ID,
        title: 'Sen',
        icon: '😴',
        color: '#6366F1',
      },
      start
    )
  );
}

export async function endSleep(sleep: Sleep, endedAt: number): Promise<void> {
  const openWakeUp = sleep.wakeUps.find((wake) => wake.end === null);
  // Dziecko obudziło się i już nie zasnęło: sen skończył się w chwili
  // przebudzenia, a samo przebudzenie przestaje być przerwą w śnie.
  const end = toMinute(
    openWakeUp ? Math.min(endedAt, openWakeUp.start) : endedAt
  );

  if (end - sleep.start < MINUTE) {
    // Przypadkowe stuknięcie „Zaczyna spać”.
    await removeEvent(sleep.event.id);
  } else {
    await updateEvent(withEnd(sleep.event, sleep.start, end));
  }
  if (openWakeUp) await removeEvent(openWakeUp.event.id);
}

const WAKE_UP_ENTRY = {
  activityId: WAKE_UP_ACTIVITY_ID,
  title: 'Przebudzenie',
  icon: '👀',
  color: '#8B7CF6',
};

export async function startWakeUp(startedAt: number): Promise<void> {
  await addEvent(await newEntry(WAKE_UP_ENTRY, toMinute(startedAt)));
}

export async function endWakeUp(wakeUp: WakeUp, endedAt: number): Promise<void> {
  // Najkrótsze przebudzenie to minuta — wpis zna tylko godziny i minuty.
  const end = Math.max(toMinute(endedAt), wakeUp.start + MINUTE);
  await updateEvent(withEnd(wakeUp.event, wakeUp.start, end));
}

export async function addWakeUp(start: number, end: number): Promise<void> {
  const entry = await newEntry(WAKE_UP_ENTRY, start);
  await addEvent(withEnd(entry, start, end));
}
