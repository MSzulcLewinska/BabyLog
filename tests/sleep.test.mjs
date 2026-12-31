// Testy przewidywania snu: `npm run test:sleep` (Node 22.18+ / 24).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith('@/')) return next(specifier, context);
    return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
  },
});

const { buildSleepPlan, eventInterval, eventsForDay, nightBreaks, sleptMinutes } =
  await import('../lib/sleep.ts');
const { sleepReminder } = await import('../lib/sleep-text.ts');

const MIN = 60_000;
let counter = 0;

const at = (day, time) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(2026, 9, day, h, m).getTime(); // październik 2026
};
const key = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clock = (ms) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const entry = (start, end, activityId = 'sleep', extra = {}) => ({
  id: `e${(counter += 1)}`,
  kind: 'custom',
  activityId,
  title: 'Sen',
  icon: '😴',
  color: '#6366F1',
  date: key(start),
  time: clock(start),
  endTime: end === null ? undefined : clock(end),
  createdAt: new Date(start + MIN).toISOString(),
  ...extra,
});

/** Dziecko z własnym rytmem: `days` dni wpisów, ostatni kończy się rano `lastDay`. */
function history({ days, lastDay, wake = '07:00', windows, nap, jitter = 0, seed = 1 }) {
  let state = seed;
  const noise = () => {
    state = (state * 16807) % 2147483647;
    return ((state / 2147483647) * 2 - 1) * jitter * MIN;
  };
  const events = [];
  for (let day = lastDay - days; day < lastDay; day += 1) {
    let t = at(day, wake) + noise();
    for (let i = 0; i < windows.length - 1; i += 1) {
      const start = t + windows[i] * MIN + noise();
      const end = start + nap * MIN + noise();
      events.push(entry(start, end));
      t = end;
    }
    const night = t + windows.at(-1) * MIN + noise();
    events.push(entry(night, at(day + 1, wake) + noise()));
  }
  return events;
}

const near = (actual, expected, tolerance, label) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} zamiast ${expected} ±${tolerance}`
  );

test('bez wpisów nie zgaduje, kiedy sen', () => {
  const plan = buildSleepPlan([], { birthDate: '2026-02-10', now: at(20, '10:00') });
  assert.equal(plan.state, 'unknown');
  assert.equal(plan.next, null);
  assert.equal(plan.rhythm.confidence, 0);
});

test('po jednej nocy liczy z normy wieku', () => {
  const now = at(20, '08:00');
  const plan = buildSleepPlan([entry(at(19, '20:00'), at(20, '07:00'))], {
    birthDate: '2026-02-10', // 8 miesięcy: czuwanie 150–225 min
    now,
  });
  assert.equal(plan.state, 'awake');
  assert.equal(plan.since, at(20, '07:00'));
  assert.equal(plan.next.kind, 'nap');
  near((plan.next.start - at(20, '07:00')) / MIN, 169, 5, 'pierwsze czuwanie');
  assert.deepEqual(plan.upcoming.map((s) => s.kind), ['nap', 'nap', 'night']);
});

test('uczy się rytmu dziecka innego niż norma', () => {
  // 8 miesięcy, ale czuwa krócej niż norma: 120 / 135 / 150 / 165 i 3 drzemki po 45 min.
  const events = history({
    days: 14, lastDay: 20, windows: [120, 140, 150, 165], nap: 45, jitter: 12, wake: '06:30',
  });
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now: at(20, '07:00') });
  near(plan.rhythm.windows.first, 120, 15, 'pierwsze czuwanie');
  near(plan.rhythm.windows.last, 165, 15, 'ostatnie czuwanie');
  near(plan.rhythm.napMinutes, 45, 12, 'długość drzemki');
  near(plan.rhythm.morningWake, 6 * 60 + 30, 12, 'pobudka');
  assert.equal(Math.round(plan.rhythm.napsPerDay), 3);
  assert.equal(plan.rhythm.confidence, 1);
  assert.deepEqual(plan.upcoming.map((s) => s.kind), ['nap', 'nap', 'nap', 'night']);
});

test('im więcej dni, tym mniejszy błąd przewidywania', () => {
  // Średnia z wielu losowych dzieci — pojedyncza próbka zależy od szczęścia.
  const seeds = Array.from({ length: 40 }, (_, i) => 101 + i * 977);
  const error = (days) =>
    seeds.reduce((sum, seed) => {
      const events = history({
        days, lastDay: 25, windows: [200, 230, 250], nap: 80, jitter: 10, wake: '07:00', seed,
      });
      const plan = buildSleepPlan(events, { birthDate: '2026-04-10', now: at(25, '07:30') });
      return sum + Math.abs((plan.next.start - plan.since) / MIN - 200);
    }, 0) / seeds.length;
  // Sama norma wieku (6 miesięcy: 139 min) myliłaby się o 61 minut.
  const none = 200 - 139;
  const [one, five, fourteen] = [1, 5, 14].map(error);
  console.log(`błąd: ${none} (norma) → ${one.toFixed(0)} (1 dzień) → ${five.toFixed(0)} (5 dni) → ${fourteen.toFixed(0)} min (14 dni)`);
  assert.ok(
    none > one && one > five && five > fourteen,
    `błędy: ${none} / ${one} / ${five} / ${fourteen} min`
  );
  assert.ok(fourteen < 10, `po 14 dniach błąd ${fourteen} min`);
});

test('nowszy rytm wygrywa ze starym', () => {
  const old = history({ days: 10, lastDay: 11, windows: [130, 140, 150, 160], nap: 45 });
  const recent = history({ days: 10, lastDay: 21, windows: [190, 200, 215], nap: 80 });
  const plan = buildSleepPlan([...old, ...recent], { birthDate: '2026-02-10', now: at(21, '07:10') });
  near(plan.rhythm.windows.first, 190, 20, 'pierwsze czuwanie');
  assert.equal(Math.round(plan.rhythm.napsPerDay), 2);
});

test('pojedynczy dziwny dzień i brakująca drzemka nie psują wyniku', () => {
  const events = history({ days: 12, lastDay: 20, windows: [150, 170, 190], nap: 75 });
  const withoutOneNap = events.filter((_, i) => i !== 16);
  const plan = buildSleepPlan(withoutOneNap, { birthDate: '2026-02-10', now: at(20, '07:10') });
  near(plan.rhythm.windows.last, 190, 15, 'ostatnie czuwanie');
  near(plan.rhythm.windows.first, 150, 15, 'pierwsze czuwanie');
});

test('trwająca drzemka: od kiedy, przewidywany koniec, dalszy plan', () => {
  const events = history({ days: 10, lastDay: 20, windows: [180, 200, 220], nap: 60 });
  events.push(entry(at(20, '10:00'), null));
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now: at(20, '10:07') });
  assert.equal(plan.state, 'asleep');
  assert.equal(plan.current.kind, 'nap');
  assert.equal(plan.since, at(20, '10:00'));
  near((plan.expectedEnd - at(20, '10:00')) / MIN, 60, 8, 'długość');
  assert.deepEqual(plan.upcoming.map((s) => s.kind), ['nap', 'night']);
});

test('krótka drzemka skraca następne czuwanie', () => {
  const events = history({ days: 10, lastDay: 20, windows: [180, 200, 220], nap: 80 });
  const after = (minutes) => {
    const end = at(20, '10:00') + minutes * MIN;
    const plan = buildSleepPlan([...events, entry(at(20, '10:00'), end)], {
      birthDate: '2026-02-10', now: end + MIN,
    });
    return (plan.next.start - end) / MIN;
  };
  assert.ok(after(30) < after(80) - 10, `${after(30)} vs ${after(80)}`);
});

test('przebudzenie: stan, czas i przespane minuty', () => {
  const events = [
    entry(at(19, '20:00'), null),
    entry(at(20, '02:00'), at(20, '02:20'), 'wake-up'),
    entry(at(20, '04:00'), null, 'wake-up'),
  ];
  const now = at(20, '04:10');
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now });
  assert.equal(plan.state, 'waking');
  assert.equal(plan.current.kind, 'night');
  assert.equal(plan.since, at(20, '04:00'));
  assert.equal(plan.current.wakeUps.length, 2);
  assert.equal(sleptMinutes(plan.current, now), 8 * 60 + 10 - 30);
  assert.equal(nightBreaks(plan.lastNight).length, 2);
});

test('noc w dwóch kawałkach to jedna noc z przebudzeniem', () => {
  const events = [
    entry(at(19, '20:15'), at(20, '01:30')),
    entry(at(20, '02:00'), at(20, '06:50')),
  ];
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now: at(20, '07:30') });
  assert.equal(plan.lastNight.segments.length, 2);
  assert.equal(plan.lastNight.start, at(19, '20:15'));
  assert.equal(plan.dayStart, at(20, '06:50'));
  assert.equal(nightBreaks(plan.lastNight).length, 1);
  assert.equal(plan.naps.length, 0);
});

test('czuwanie w środku nocy nie zapowiada drzemki', () => {
  const plan = buildSleepPlan([entry(at(19, '20:15'), at(20, '01:30'))], {
    birthDate: '2026-02-10', now: at(20, '01:45'),
  });
  assert.equal(plan.nightWaking, true);
  assert.equal(plan.next.kind, 'night');
  near((plan.next.end - at(20, '07:00')) / MIN, 0, 30, 'poranek');
});

test('noc wpisana rano z dzisiejszą datą cofa się o dobę', () => {
  const event = entry(at(20, '20:00'), at(21, '07:00'), 'sleep', {
    createdAt: new Date(at(20, '07:30')).toISOString(),
  });
  // Tego samego ranka i kilka dni później — ten sam wynik.
  for (const now of [at(20, '08:00'), at(24, '12:00')]) {
    const interval = eventInterval(event, now);
    assert.equal(interval.start, at(19, '20:00'));
    assert.equal(interval.end, at(20, '07:00'));
  }
});

test('noc zaczęta przyciskiem wczoraj widać też dzisiaj', () => {
  const night = entry(at(19, '20:00'), at(20, '07:00'));
  const nap = entry(at(20, '10:00'), at(20, '11:00'));
  const now = at(20, '12:00');
  assert.deepEqual(eventsForDay([night, nap], '2026-10-20', now), [night, nap]);
  assert.deepEqual(eventsForDay([night, nap], '2026-10-19', now), [night]);
  assert.deepEqual(eventsForDay([night, nap], '2026-10-21', now), []);
});

test('ten sam sen zapisany przez oboje rodziców liczy się raz', () => {
  const events = [
    entry(at(19, '20:00'), at(20, '07:00')),
    entry(at(20, '10:00'), at(20, '11:00')),
    entry(at(20, '10:05'), at(20, '10:55')),
  ];
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now: at(20, '11:30') });
  assert.equal(plan.naps.length, 1);
});

test('zapomniany, niezakończony sen nie trwa wiecznie', () => {
  const plan = buildSleepPlan([entry(at(18, '10:00'), null)], {
    birthDate: '2026-02-10', now: at(20, '10:00'),
  });
  assert.equal(plan.state, 'unknown');
  assert.equal(plan.current, null);
});

test('przegapiona pora snu: plan zostaje spójny', () => {
  const events = history({ days: 10, lastDay: 20, windows: [150, 170, 190], nap: 75 });
  const now = at(20, '10:30'); // drzemka miała być o 9:30
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now });
  assert.ok(plan.next.start < now);
  const later = plan.upcoming.slice(1);
  assert.ok(later.every((s, i) => s.start > (i ? later[i - 1].end : now)));
  assert.equal(plan.upcoming.at(-1).kind, 'night');
});

test('każda pora doby, każdy wiek: brak wyjątków i poprawna kolejność', () => {
  for (const birthDate of [undefined, '2026-10-01', '2026-07-01', '2026-02-10', '2025-08-01', '2024-01-01', '2020-01-01']) {
    const events = history({ days: 9, lastDay: 20, windows: [150, 170, 190], nap: 75, jitter: 25 });
    for (let now = at(20, '00:00'); now < at(21, '00:00'); now += 13 * MIN) {
      const plan = buildSleepPlan(events, { birthDate, now });
      const label = `${birthDate} ${clock(now)}`;
      for (const s of plan.upcoming) {
        assert.ok(Number.isFinite(s.start) && s.end > s.start, `${label}: ${clock(s.start)}–${clock(s.end)}`);
      }
      for (let i = 1; i < plan.upcoming.length; i += 1) {
        assert.ok(plan.upcoming[i].start >= plan.upcoming[i - 1].end, label);
      }
      assert.ok(plan.bedtime > plan.dayStart || plan.nightWaking || plan.current, label);
    }
  }
});

test('przypomnienie: 10 minut przed snem, z imieniem, tylko gdy dziecko czuwa', () => {
  const events = history({ days: 10, lastDay: 20, windows: [180, 200, 220], nap: 60 });
  const options = (now) => ({ birthDate: '2026-02-10', now });

  const morning = buildSleepPlan(events, options(at(20, '08:00')));
  const nap = sleepReminder(morning, 'Róża');
  near((morning.next.start - nap.at) / MIN, 10, 2.5, 'wyprzedzenie');
  assert.match(nap.title, /drzemka/);
  assert.match(nap.body, /Róża/);
  assert.match(sleepReminder(morning, undefined).body, /Maluch/);

  // Upływ czasu nie przesuwa godziny ani nie zmienia tekstu.
  for (let now = at(20, '08:00'); now < morning.next.start; now += 7 * MIN) {
    assert.deepEqual(sleepReminder(buildSleepPlan(events, options(now)), 'Róża'), nap);
  }

  const asleep = [...events, entry(at(20, '10:00'), null)];
  assert.equal(sleepReminder(buildSleepPlan(asleep, options(at(20, '10:20'))), 'Róża'), null);

  const bothNaps = [
    ...events,
    entry(at(20, '10:00'), at(20, '11:00')),
    entry(at(20, '14:20'), at(20, '15:20')),
  ];
  const night = sleepReminder(buildSleepPlan(bothNaps, options(at(20, '16:00'))), 'Róża');
  assert.match(night.title, /sen nocny/);

  const waking = buildSleepPlan([entry(at(19, '20:15'), at(20, '01:30'))], options(at(20, '01:45')));
  assert.equal(sleepReminder(waking, 'Róża'), null);
  assert.equal(sleepReminder(buildSleepPlan([], options(at(20, '10:00'))), 'Róża'), null);
});

test('kilkuminutowe przyśnięcie nie zeruje czuwania', () => {
  const events = history({ days: 9, lastDay: 20, windows: [170, 190, 215], nap: 70 });
  const options = { birthDate: '2026-02-10', now: at(20, '13:10') };
  const before = buildSleepPlan(events, options);
  const plan = buildSleepPlan([...events, entry(at(20, '13:05'), at(20, '13:08'))], options);
  assert.equal(plan.next.kind, 'nap');
  assert.equal(plan.next.start, before.next.start);
  assert.equal(plan.since, before.since);
  assert.equal(plan.naps.length, 1, 'na liście nadal je widać');
});

test('za długo do nocy: podpowiada krótszą drzemkę', () => {
  const events = history({ days: 9, lastDay: 20, windows: [170, 190, 215], nap: 70 });
  // Jedna krótka drzemka w porze obiadu; do zwykłej nocy (ok. 19:15) sześć godzin.
  events.push(entry(at(20, '12:45'), at(20, '13:10')));
  const plan = buildSleepPlan(events, { birthDate: '2026-02-10', now: at(20, '13:15') });
  assert.equal(plan.next.kind, 'nap');
  const night = plan.upcoming.at(-1);
  const nap = plan.upcoming.at(-2);
  assert.ok((night.start - nap.end) / MIN <= 215 + 30, 'czuwanie przed nocą w normie');
});

test('nowy dzień dolicza się od porannej pobudki', () => {
  const learned = (events, now) =>
    buildSleepPlan(events, { birthDate: '2026-02-10', now }).rhythm.daysLearned;
  const nap = entry(at(19, '13:00'), at(19, '14:10'));
  const ongoing = entry(at(19, '20:00'), null);
  const night = entry(at(19, '20:00'), at(20, '07:00'));

  assert.equal(learned([nap], at(19, '15:00')), 1);
  assert.equal(learned([nap, ongoing], at(19, '23:00')), 1, 'wieczór to ten sam dzień');
  assert.equal(learned([nap, ongoing], at(20, '06:00')), 1, 'noc jeszcze trwa');
  assert.equal(learned([nap, night], at(20, '07:05')), 2, 'pobudka zaczyna drugi dzień');

  // Dzisiejsza drzemka nie liczy tego samego dnia drugi raz.
  const todayNap = entry(at(20, '09:30'), at(20, '10:30'));
  assert.equal(learned([nap, night, todayNap], at(20, '11:00')), 2);
  // Pobudka w środku nocy to nie nowy dzień.
  assert.equal(learned([nap, entry(at(19, '20:00'), at(20, '02:00'))], at(20, '02:10')), 1);
});

test('licznik rośnie o jeden każdego ranka, aż do pełnego poznania', () => {
  const events = history({ days: 16, lastDay: 20, windows: [170, 190, 215], nap: 70 });
  const seen = [];
  for (let day = 5; day <= 20; day += 1) {
    const now = at(day, '07:30');
    const known = events.filter((e) => eventInterval(e, at(21, '00:00')).start < now);
    seen.push(buildSleepPlan(known, { birthDate: '2026-02-10', now }).rhythm.daysLearned);
  }
  assert.deepEqual(seen, seen.map((_, i) => i + 2));
});
