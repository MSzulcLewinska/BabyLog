// Kiedy przypomnienie o śnie jest ustawiane, przesuwane i odwoływane.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

// Atrapy telefonu: pamięć i powiadomienia systemowe.
const phone = { storage: new Map(), scheduled: new Map(), log: [] };
globalThis.__phone = phone;
const fakes = {
  '@react-native-async-storage/async-storage': `export default {
    getItem: async (key) => __phone.storage.get(key) ?? null,
    setItem: async (key, value) => void __phone.storage.set(key, value),
  };`,
  'expo-notifications': `
    export const AndroidImportance = { HIGH: 4 };
    export const SchedulableTriggerInputTypes = { DATE: 'date' };
    export const setNotificationChannelAsync = async () => {};
    export const cancelScheduledNotificationAsync = async (id) => {
      if (__phone.scheduled.delete(id)) __phone.log.push('cancel');
    };
    export const scheduleNotificationAsync = async (request) => {
      __phone.scheduled.set(request.identifier, request);
      __phone.log.push('schedule');
    };`,
  'react-native': `export const Platform = { OS: 'android' };`,
};
const root = new URL('../', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (fakes[specifier]) {
      return {
        url: `data:text/javascript,${encodeURIComponent(fakes[specifier])}`,
        shortCircuit: true,
      };
    }
    if (!specifier.startsWith('@/')) return next(specifier, context);
    return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
  },
});
const { syncSleepReminder } = await import('../lib/sleep-reminder.ts');

const MIN = 60_000;
const T0 = Date.UTC(2026, 9, 20, 9, 0);
const setClock = (minutes) => {
  Date.now = () => T0 + minutes * MIN;
};
const reminder = (atMinutes, since = T0) => ({
  at: T0 + atMinutes * MIN, since, title: 'Drzemka', body: 'Róża',
});
const plannedAt = () => {
  const [request] = [...phone.scheduled.values()];
  return request ? (request.trigger.date.getTime() - T0) / MIN : null;
};

beforeEach(() => {
  phone.storage.clear();
  phone.scheduled.clear();
  phone.log.length = 0;
  setClock(0);
});

test('zmiana planu przesuwa przypomnienie, a nie dokłada drugiego', async () => {
  await syncSleepReminder(reminder(60));
  assert.equal(plannedAt(), 60);
  await syncSleepReminder(reminder(75));
  assert.equal(plannedAt(), 75);
  assert.equal(phone.scheduled.size, 1);
});

test('gdy dziecko zaśnie, przypomnienie znika', async () => {
  await syncSleepReminder(reminder(60));
  await syncSleepReminder(null);
  assert.equal(phone.scheduled.size, 0);
});

test('spóźnione przez Androida przypomnienie nie jest kasowane', async () => {
  await syncSleepReminder(reminder(60));
  setClock(61);
  await syncSleepReminder(reminder(60));
  assert.equal(phone.scheduled.size, 1);
});

test('drobna zmiana godziny po wysłaniu nie przypomina drugi raz', async () => {
  await syncSleepReminder(reminder(60));
  phone.scheduled.clear(); // dostarczone
  setClock(61);
  await syncSleepReminder(reminder(65));
  assert.equal(phone.scheduled.size, 0);
  // Ale po kolejnym śnie — nowe czuwanie, nowe przypomnienie.
  await syncSleepReminder(reminder(200, T0 + 120 * MIN));
  assert.equal(plannedAt(), 200);
});

test('nieaktualne przypomnienie nie zostaje, gdy pora snu już minęła', async () => {
  await syncSleepReminder(reminder(60));
  setClock(20);
  await syncSleepReminder(reminder(10));
  assert.equal(phone.scheduled.size, 0);
});
