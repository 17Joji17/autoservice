import { useEffect, useState } from 'react';
import { apiErrorMessage } from '../api/client';

export function useApiList<T>(
  load: (signal: AbortSignal) => Promise<T[]>,
  errorMessage = apiErrorMessage,
) {
  const [items, setItems] = useState<T[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; attempt: number; error: string }>();

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setItems(data);
        setResult({ load, attempt, error: '' });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ load, attempt, error: errorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [load, attempt, errorMessage]);

  const current = result?.load === load && result.attempt === attempt ? result : undefined;

  return {
    items,
    setItems,
    loading: !current,
    error: current?.error ?? '',
    retry: () => setAttempt((value) => value + 1),
  };
}
