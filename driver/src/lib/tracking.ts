import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { route, showPrice } from './orders';
import { supabase } from './supabase';
import type { OpenOrder } from './types';

const TASK = 'share-location';
const CHANNEL = 'calls';
const BUSY_REMINDER = 'still-busy';
const BUSY_REMINDER_SECONDS = 3 * 60 * 60;
const LAST_REMINDER = 'last-reminded-call';
const ORDERS_CHANNEL = 'orders';
const TOLD_ORDERS = 'told-orders';

// Android keeps quiet about a notification while the app is open, unless told otherwise. A new order is worth a sound.
Notifications.setNotificationHandler({
  handleNotification: async ({ request }) => {
    const isOrder = Boolean(request.content.data?.order);
    return { shouldShowBanner: isOrder, shouldShowList: isOrder, shouldPlaySound: isOrder, shouldSetBadge: false };
  },
});

async function send({ coords }: Location.LocationObject) {
  const { data: call, error } = await supabase.rpc('update_location', { p_lat: coords.latitude, p_lng: coords.longitude });
  // Blocked or signed out elsewhere: stop following the driver. Other errors wait for the next position.
  if (error?.message === 'not_approved') await stopTracking();
  else if (call) await remind(String(call));
  if (!error) await tellAboutOrders();
}

/** The position is sent every half minute even with the screen off, so asking then needs no push service. */
async function tellAboutOrders() {
  const { data } = await supabase.rpc('open_orders');
  const orders = data as OpenOrder[] | null;
  if (!orders?.length) return;
  const told: number[] = JSON.parse((await AsyncStorage.getItem(TOLD_ORDERS)) ?? '[]');
  const fresh = orders.filter((o) => !told.includes(o.id));
  if (!fresh.length) return;
  await AsyncStorage.setItem(TOLD_ORDERS, JSON.stringify([...told, ...fresh.map((o) => o.id)].slice(-50)));
  const [first] = fresh; // the nearest
  await Notifications.scheduleNotificationAsync({
    content: {
      title: fresh.length > 1 ? `${fresh.length} шинэ захиалга` : `Шинэ захиалга: ${showPrice(first)}`,
      body: route(first),
      data: { order: first.id },
    },
    trigger: { channelId: ORDERS_CHANNEL },
  });
}

/** Without this, a driver who agreed a job by phone easily forgets to stop showing as free. */
async function remind(call: string) {
  if ((await AsyncStorage.getItem(LAST_REMINDER)) === call) return;
  await AsyncStorage.setItem(LAST_REMINDER, call);
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Ажилдаа тохирсон уу?', body: 'Хэрэглэгчтэй тохирсон эсэхээ TeeverHub дээр тэмдэглээрэй.' },
    trigger: { channelId: CHANNEL },
  });
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  const latest = data?.locations.at(-1);
  if (!error && latest) await send(latest);
});

/** A truck left on "busy" gets no calls, so ask after a few hours whether the job is done. */
export async function scheduleBusyReminder(busy: boolean) {
  await Notifications.cancelScheduledNotificationAsync(BUSY_REMINDER);
  if (!busy) return;
  await Notifications.scheduleNotificationAsync({
    identifier: BUSY_REMINDER,
    content: { title: 'Ажлаа дууссан уу?', body: 'Дууссан бол "Сул" болгоорой. Тэгвэл хэрэглэгчид танд залгаж эхэлнэ.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: BUSY_REMINDER_SECONDS, channelId: CHANNEL },
  });
}

/** Starts sharing. Returns false when the driver has not allowed location. */
export async function startTracking(): Promise<boolean> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return false;
  // Android asks about notifications only once a channel exists. Sharing works even if the driver refuses.
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Дуудлагын сануулга',
    importance: Notifications.AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync(ORDERS_CHANNEL, {
    name: 'Шинэ захиалга',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
  });
  await Notifications.requestPermissionsAsync();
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
