import * as SecureStore from 'expo-secure-store';

/** Small values, encrypted with a key that never leaves the phone. */
export const storage = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
