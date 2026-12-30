import { subscribe } from '@/lib/bus';
import { loadCachedEvents, loadEvents } from '@/lib/storage';
import type { LogEvent } from '@/lib/types';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Wpisy na żywo: po każdej zmianie najpierw to, co jest już w telefonie,
 * a potem odpowiedź z chmury. Bez tego po stuknięciu „Zaczyna spać” ekran
 * przez chwilę pokazywał stary stan i łatwo było zapisać sen dwa razy.
 */
export function useLiveEvents(): LogEvent[] | null {
  const [events, setEvents] = useState<LogEvent[] | null>(null);

  useEffect(() => {
    let active = true;
    let latestRequest = 0;

    const run = () => {
      const request = ++latestRequest;
      let cloudAnswered = false;

      loadCachedEvents().then(
        (cached) => {
          // Pusta pamięć to zwykle przełączanie dziecka — czekamy na chmurę.
          if (
            active &&
            request === latestRequest &&
            !cloudAnswered &&
            cached.length > 0
          ) {
            setEvents(cached);
          }
        },
        () => {
          // zostają poprzednie dane
        }
      );

      loadEvents().then(
        (fresh) => {
          if (!active || request !== latestRequest) return;
          cloudAnswered = true;
          setEvents(fresh);
        },
        () => {
          // błąd ładowania — zostają poprzednie dane
        }
      );
    };

    run();
    const unsubscribe = subscribe(run);
    // Drugi rodzic mógł w tym czasie zaznaczyć sen albo pobudkę.
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') run();
    });
    return () => {
      active = false;
      unsubscribe();
      appState.remove();
    };
  }, []);

  return events;
}
