/** What expo-secure-store has, in memory. As on the phone, every answer comes later. */
export const secrets = new Map<string, string>();

const later = () => new Promise<void>((resolve) => setImmediate(resolve));

export const secureStore = {
  getItemAsync: jest.fn(async (name: string) => {
    await later();
    return secrets.get(name) ?? null;
  }),
  setItemAsync: jest.fn(async (name: string, value: string) => {
    await later();
    secrets.set(name, value);
  }),
  deleteItemAsync: jest.fn(async (name: string) => {
    await later();
    secrets.delete(name);
  }),
};
