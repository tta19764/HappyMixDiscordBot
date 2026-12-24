import {
  Accuracy,
  getCurrentPositionAsync,
  getLastKnownPositionAsync,
  hasServicesEnabledAsync,
  requestForegroundPermissionsAsync,
} from 'expo-location';
import type { Point } from '@/places/map';

/** Where the phone is, read once. Fails when that isn't allowed or takes too long. */
export async function readHere(): Promise<Point> {
  const { granted } = await requestForegroundPermissionsAsync();
  if (!granted) throw new Error();
  // Google's dialog is only for a phone with location off: GPS alone is enough without its "Location Accuracy".
  const mayShowUserSettingsDialog = !(await hasServicesEnabledAsync());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 15_000);
  });
  const found =
    (await Promise.race([
      getCurrentPositionAsync({ accuracy: Accuracy.High, mayShowUserSettingsDialog }),
      late,
    ]).finally(() => clearTimeout(timer))) ?? (await getLastKnownPositionAsync({ maxAge: 120_000 }));
  if (!found) throw new Error();
  return { latitude: found.coords.latitude, longitude: found.coords.longitude };
}
