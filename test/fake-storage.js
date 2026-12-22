export function fakeStorage(saved = {}) {
  const items = new Map(Object.entries(saved));
  globalThis.localStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    dump: () => Object.fromEntries(items),
  };
}

export function blockStorage() {
  const blocked = () => {
    throw new Error("blocked");
  };
  globalThis.localStorage = { getItem: blocked, setItem: blocked };
}
