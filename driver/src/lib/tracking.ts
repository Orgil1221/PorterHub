import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';
import { supabase } from './supabase';

const TASK = 'share-location';

async function send({ coords }: Location.LocationObject) {
  const { error } = await supabase.rpc('update_location', { p_lat: coords.latitude, p_lng: coords.longitude });
  // Blocked or signed out elsewhere: stop following the driver. Other errors wait for the next position.
  if (error?.message === 'not_approved') await stopTracking();
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  const latest = data?.locations.at(-1);
  if (!error && latest) await send(latest);
});

/** Starts sharing. Returns false when the driver has not allowed location. */
export async function startTracking(): Promise<boolean> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return false;
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    // Only affects whether the "sharing location" notice is visible, so a refusal is fine.
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) return true;
  // A foreground service started from the open app keeps working with the screen off,
  // so the app does not need Android's separate background location permission.
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 30_000,
    distanceInterval: 0,
    foregroundService: {
      notificationTitle: 'TeeverHub ажиллаж байна',
      notificationBody: 'Байршлыг тань дамжуулж байна. Зогсоох бол "Амарсан" болгоно уу.',
      notificationColor: '#1d4fc4',
      killServiceOnDestroy: false,
    },
  });
  return true;
}

export async function stopTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
}

/** Puts the truck on the map right away instead of waiting for the first timed update. */
export async function sendCurrentPosition() {
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }));
  await send(position);
}
