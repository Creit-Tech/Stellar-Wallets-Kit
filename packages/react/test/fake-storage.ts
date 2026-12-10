/**
 * Installs a Map-based `localStorage` fake on `globalThis` for tests. Returns
 * a restore function.
 */
export function installFakeLocalStorage(): { restore: () => void } {
  const previous = (globalThis as { localStorage?: Storage }).localStorage;
  const map = new Map<string, string>();
  const fake = {
    getItem: (key: string): string | null => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string): void => {
      map.set(key, String(value));
    },
    removeItem: (key: string): void => {
      map.delete(key);
    },
    clear: (): void => {
      map.clear();
    },
    key: (index: number): string | null => [...map.keys()][index] ?? null,
    get length(): number {
      return map.size;
    },
  };
  (globalThis as { localStorage?: Storage }).localStorage = fake as unknown as Storage;
  return {
    restore: (): void => {
      (globalThis as { localStorage?: Storage }).localStorage = previous;
    },
  };
}
