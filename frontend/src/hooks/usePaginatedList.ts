import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiErrorMessage } from '../api/client';
import { appendPage, type Page } from '../api/pagination';

type Loader<T> = (offset: number, signal: AbortSignal) => Promise<Page<T>>;
type Query<T> = { load: Loader<T>; attempt: number; scope: string };
type Result<T> = Page<T> & { query: Query<T>; error: string };

export function usePaginatedList<T extends { id: number }>(
  load: Loader<T>,
  errorMessage = apiErrorMessage,
  scope = '',
) {
  const [attempt, setAttempt] = useState(0);
  const query = useMemo(() => ({ load, attempt, scope }), [load, attempt, scope]);
  const [result, setResult] = useState<Result<T>>();
  const [pendingNext, setPendingNext] = useState<Query<T>>();
  const [nextError, setNextError] = useState<{ query: Query<T>; message: string }>();
  const nextRequest = useRef<AbortController>(undefined);
  const current = result?.query === query ? result : undefined;

  useEffect(() => {
    const controller = new AbortController();
    query.load(0, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setResult({ ...page, query, error: '' });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ query, items: [], nextOffset: null, error: errorMessage(error) });
        }
      },
    );
    return () => {
      controller.abort();
      nextRequest.current?.abort();
      nextRequest.current = undefined;
    };
  }, [query, errorMessage]);

  const retry = useCallback(() => {
    nextRequest.current?.abort();
    nextRequest.current = undefined;
    setAttempt((value) => value + 1);
  }, []);

  function loadMore() {
    if (!current || current.nextOffset === null || nextRequest.current) return;
    const controller = new AbortController();
    nextRequest.current = controller;
    setPendingNext(query);
    setNextError(undefined);
    load(current.nextOffset, controller.signal)
      .then(
        (page) => {
          if (controller.signal.aborted) return;
          setResult((previous) =>
            previous?.query === query ? { ...previous, ...appendPage(previous, page) } : previous,
          );
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setNextError({ query, message: errorMessage(error) });
        },
      )
      .finally(() => {
        if (nextRequest.current !== controller) return;
        nextRequest.current = undefined;
        setPendingNext(undefined);
      });
  }

  return {
    replaceItem(item: T) {
      setResult((previous) =>
        previous?.query === query
          ? { ...previous, items: previous.items.map((row) => (row.id === item.id ? item : row)) }
          : previous,
      );
    },
    items: current?.items ?? [],
    loading: !current,
    error: current?.error ?? '',
    hasMore: Boolean(current && current.nextOffset !== null),
    loadingMore: pendingNext === query,
    moreError: nextError?.query === query ? nextError.message : '',
    loadMore,
    retry,
  };
}
