// The only place the app talks to storage. To add another backend later
// (SQLite, Supabase), change this file and nothing else.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionName } from './types';

/** 'example' = showing data.example/, read-only. 'local' = the user's own data/. */
export type Mode = 'example' | 'local';

const listeners = new Set<(name: string) => void>();

if (import.meta.hot) {
  import.meta.hot.on('data:changed', (payload: { name: string }) => {
    listeners.forEach((listener) => listener(payload.name));
  });
}

export function useCollection<T>(name: CollectionName) {
  const [items, setItems] = useState<T[]>([]);
  const [mode, setMode] = useState<Mode>('example');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<T[]>([]);
  current.current = items;

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/data/${name}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as T[];
      setMode(response.headers.get('X-Data-Mode') === 'local' ? 'local' : 'example');
      setItems(data);
      setError(null);
    } catch (e) {
      setError(`Could not load ${name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  }, [name]);

  useEffect(() => {
    void load();
    const listener = (changed: string) => {
      if (changed === name || changed === '*') void load();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [load, name]);

  const save = useCallback(
    async (next: T[]) => {
      const previous = current.current;
      current.current = next;
      setItems(next);
      try {
        const response = await fetch(`/api/data/${name}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setError(null);
      } catch (e) {
        setItems(previous);
        setError(`Could not save ${name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [name],
  );

  /** Saves a change computed from the latest items, so two quick edits never overwrite each other. */
  const change = useCallback((fn: (items: T[]) => T[]) => save(fn(current.current)), [save]);

  return { items, mode, loading, error, save, change };
}
