import { subscribe } from '@/lib/bus';
import { useEffect, useRef, useState } from 'react';

export function useLiveData<T>(loader: () => Promise<T>): T | null {
  const [data, setData] = useState<T | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let active = true;
    let latestRequest = 0;

    const run = () => {
      const request = ++latestRequest;
      loaderRef.current().then(
        (value) => {
          // Starsze pobranie może skończyć się po nowszym — wtedy
          // nie nadpisujemy świeżych danych nieaktualnymi.
          if (active && request === latestRequest) setData(value);
        },
        () => {
          // błąd ładowania — zostają poprzednie dane
        }
      );
    };

    run();

    const unsubscribe = subscribe(run);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return data;
}
