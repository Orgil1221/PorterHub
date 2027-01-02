import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { helpersText, km, ON_MAP, route, showPrice, skipOrder, skippedOrders } from './orders';
import { supabase } from './supabase';
import type { Ad, OpenOrder } from './types';

const TASK = 'share-location';
const CHANNEL = 'calls';
const BUSY_REMINDER = 'still-busy';
const BUSY_REMINDER_SECONDS = 3 * 60 * 60;
const LAST_REMINDER = 'last-reminded-call';
// Android never changes a channel once it exists, so new settings need a new name.
const ORDERS_CHANNEL = 'new-orders';
const OLD_ORDERS_CHANNEL = 'orders';
const ORDER_ACTIONS = 'order';
/** The button that passes over an order without opening the app. */
export const SKIP_ACTION = 'skip';
const TOLD_ORDERS = 'told-orders';
const ADS_CHANNEL = 'ads';
const TOLD_AD = 'last-told-ad';
/** The newest cargo ad this driver has seen in the list. */
export const SEEN_AD = 'last-seen-ad';
const ASK_FOR_ADS_MS = 10 * 60_000; // ads are for later days, so there is no hurry
let askedForAds = 0;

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
  if (error) return;
  await tellAboutOrders();
  if (Date.now() - askedForAds > ASK_FOR_ADS_MS) await tellAboutAds();
}

/** The position is sent every half minute even with the screen off, so asking then needs no push service. */
async function tellAboutOrders() {
  const { data } = await supabase.rpc('open_orders');
  const orders = data as OpenOrder[] | null;
  if (orders) await announceOrders(orders);
}

const lines = (o: OpenOrder) =>
  [
    `Хаанаас: ${o.from_label || ON_MAP} (танаас ${km(o.away_m)})`,
    `Хаашаа: ${o.to_label || ON_MAP} (${km(o.distance_m)} зам)`,
    o.cargo && `Ачаа: ${o.cargo}`,
    o.helpers > 0 && helpersText(o.helpers),
  ].filter(Boolean).join('\n');

/** Takes notifications about orders off the phone once none of theirs can be taken any more. */
async function clearOrders(isOpen: (id: number) => boolean) {
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    const ids = request.content.data?.orders;
    if (Array.isArray(ids) && !ids.some(isOpen)) await Notifications.dismissNotificationAsync(request.identifier);
  }
}

/** Tells the driver once about each order that can be taken now. */
export async function announceOrders(orders: OpenOrder[]) {
  const skipped = await skippedOrders();
  const wanted = orders.filter((o) => !skipped.includes(o.id));
  await clearOrders((id) => wanted.some((o) => o.id === id));
  if (!wanted.length) return;
  const told: number[] = JSON.parse((await AsyncStorage.getItem(TOLD_ORDERS)) ?? '[]');
  const fresh = wanted.filter((o) => !told.includes(o.id));
  if (!fresh.length) return;
  await AsyncStorage.setItem(TOLD_ORDERS, JSON.stringify([...told, ...fresh.map((o) => o.id)].slice(-50)));
  const [first] = fresh; // the nearest
  const one = fresh.length === 1;
  await Notifications.scheduleNotificationAsync({
    identifier: `order-${first.id}`, // the same order never shows twice
    content: {
      title: one ? `Шинэ захиалга: ${showPrice(first)}` : `${fresh.length} шинэ захиалга`,
      body: one ? lines(first) : fresh.map((o) => `${route(o)}, ${showPrice(o)}`).join('\n'),
      data: { order: first.id, orders: fresh.map((o) => o.id) },
      color: '#1d4fc4',
      threadIdentifier: `order-${first.id}`, // else Android folds it together with the tracking notice, and the details are hidden
      ...(one && { categoryIdentifier: ORDER_ACTIONS }),
    },
    trigger: { channelId: ORDERS_CHANNEL },
  });
}

// Here and not on a screen: while on duty this file runs even after the app's screen was swiped away.
Notifications.addNotificationResponseReceivedListener(({ actionIdentifier, notification }) => {
  const order = notification.request.content.data?.order;
  if (actionIdentifier !== SKIP_ACTION || typeof order !== 'number') return;
  Promise.all([skipOrder(order), Notifications.dismissNotificationAsync(notification.request.identifier)]).catch(console.warn);
});

/** One notification for all the cargo ads posted since the last one. */
async function tellAboutAds() {
  askedForAds = Date.now();
  const { data } = await supabase.rpc('open_ads');
  const known = Math.max(Number(await AsyncStorage.getItem(TOLD_AD)), Number(await AsyncStorage.getItem(SEEN_AD)));
  const fresh = ((data ?? []) as Ad[]).filter((a) => a.id > known);
  if (!fresh.length) return;
  await AsyncStorage.setItem(TOLD_AD, String(Math.max(...fresh.map((a) => a.id))));
  await Notifications.scheduleNotificationAsync({
    content: {
      title: fresh.length > 1 ? `Орон нутгийн ${fresh.length} шинэ зар` : 'Орон нутгийн шинэ зар',
      body: [...new Set(fresh.map((a) => `${a.from_place} → ${a.to_place}`))].slice(0, 3).join(', '),
      data: { ads: true },
    },
    trigger: { channelId: ADS_CHANNEL },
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
    vibrationPattern: [0, 500, 200, 500, 200, 800],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, // it holds no phone number
  });
  await Notifications.deleteNotificationChannelAsync(OLD_ORDERS_CHANNEL);
  await Notifications.setNotificationCategoryAsync(ORDER_ACTIONS, [
    { identifier: 'open', buttonTitle: 'Дэлгэрэнгүй', options: { opensAppToForeground: true } },
    { identifier: SKIP_ACTION, buttonTitle: 'Өнгөрөөх', options: { opensAppToForeground: false } },
  ]);
  await Notifications.setNotificationChannelAsync(ADS_CHANNEL, {
    name: 'Орон нутгийн зар',
    importance: Notifications.AndroidImportance.DEFAULT,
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
