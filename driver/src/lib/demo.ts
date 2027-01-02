import type { Ad, Driver, FleetTruck, Message, MyOrder, OpenOrder, Status } from './types';

// Stands in for the server so every screen can be seen without Supabase: EXPO_PUBLIC_DEMO=1.
// Everything here is invented and is forgotten when the app restarts. Any phone number signs in with DEMO_CODE.
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

const ME = '00000000-0000-4000-8000-000000000001';
const CENTER = { lat: 47.9189, lng: 106.9176 };
const APPROVAL_MS = 15_000;
const ORDER_AFTER_MS = 10_000;
const NEXT_ORDER_AFTER_MS = 30_000;
const CALL_AFTER_MS = 60_000;
const REMIND_AFTER_MS = 60_000;

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const types = [
  { code: 'porter', name: 'Портер', active: true },
  { code: 'bongo', name: 'Бонго', active: true },
  { code: 'amjirgaa', name: 'Амжиргаа', active: true },
  { code: 'mayati', name: 'Маяти', active: true },
  { code: 'kran', name: 'Крантай машин', active: true },
  { code: 'tonn5', name: '5 тонн', active: true },
  { code: 'samosval', name: 'Самосвал', active: true },
  { code: 'shlanz', name: 'Шланз', active: true },
];

let me: Driver | null = {
  id: ME, name: 'Туршилт Бат', phone: '+97699112233', vehicle_type: 'porter', vehicle_model: 'Hyundai Porter 2, 1 тонн',
  plate: '1234УБА', body: 'box', insured: true, photo_path: null, approval: 'approved', review_note: null, status: 'off',
};
let savedAt = 0;
let position = CENTER;
let freeSince = 0;
let call: { id: number; created_at: string } | null = null;
let offered: OpenOrder[] = [];
let given = 0; // how many of DEMO_ORDERS have come since the driver went on duty
let mine: MyOrder | null = null;
let lastId = Math.floor(Date.now() / 1000); // the phone remembers which orders it has shown, so each start needs new numbers

const others: FleetTruck[] = (
  [
    ['Ганзориг', 'bongo', 'free', 0.006, -0.009], ['Мөнхбат', 'amjirgaa', 'busy', -0.005, 0.013],
    ['Тэмүүлэн', 'porter', 'free', -0.004, -0.016], ['Энхтуяа', 'porter', 'free', 0.009, 0.02], ['Дорж', 'bongo', 'busy', -0.011, 0.005],
  ] as [string, string, Status, number, number][]
).map(([name, vehicle_type, status, dLat, dLng], i) => ({
  id: `demo-${i}`, name, vehicle_type, status, lat: CENTER.lat + dLat, lng: CENTER.lng + dLng,
}));

let messages: Message[] = [
  { id: 3, driver_id: 'demo-2', author_name: 'Тэмүүлэн', body: 'Яармаг руу хоёр машин хэрэгтэй хүн залгалаа. Сул хүн байна уу?', created_at: ago(6) },
  { id: 2, driver_id: 'demo-0', author_name: 'Ганзориг', body: 'Нарны замд түгжрэлтэй байна, Энхтайваны гүүрээр яваарай.', created_at: ago(25) },
  { id: 1, driver_id: 'demo-3', author_name: 'Энхтуяа', body: 'Сайн байцгаана уу', created_at: ago(180) },
];

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ulaanbaatar' });
let ads: Ad[] = (
  [
    [1, 'Дархан-Уул', 'Дархан сум', 'Баянгол, 3-р хороолол', 'Хөргөгч, угаалгын машин, 6 хайрцаг', 'Сараа', 'porter', 250_000],
    [3, 'Өвөрхангай', 'Арвайхээр', '100 айл', 'Барилгын материал, 3 тонн орчим', 'Батбаяр', 'mayati', null],
    [6, 'Хөвсгөл', 'Мөрөн', 'Баянзүрх, 13-р хороолол', 'Айлын нүүдэл: гэрийн тавилга, 1 тонн орчим', 'Оюунаа', 'bongo', 900_000],
    [8, 'Дорнод', 'Чойбалсан', 'Нарантуул зах', 'Дэлгүүрийн бараа, 40 хайрцаг', 'Нараа', null, null],
  ] as [number, string, string, string, string, string, string | null, number | null][]
).map(([day, to_place, to_detail, from_detail, cargo, name, vehicle_type, price], i) => ({
  id: i + 1, name, from_place: 'Улаанбаатар', from_detail, to_place, to_detail, load_date: inDays(day), cargo, vehicle_type, price,
  created_at: ago(60 * (i + 1)), phone: null,
}));

const days = Array.from({ length: 30 }, (_, i) => {
  const calls = (i * 7) % 6;
  const agreed = Math.ceil(calls / 2);
  return { day: new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10), calls, agreed, income: agreed * 45_000 };
});

function setStatus(status: Status) {
  if (!me) return;
  me = { ...me, status };
  freeSince = status === 'free' ? Date.now() : 0;
  offered = [];
  given = 0;
  if (status !== 'busy' && mine?.agreed) mine = null;
}

const TRIP_PRICES: Record<string, [number, number]> = { porter: [100_000, 150_000], bongo: [100_000, 150_000], amjirgaa: [70_000, 80_000] };
const HELPER_PRICE = 50_000;

const DEMO_ORDERS = [
  {
    from_label: 'Сансарын үйлчилгээний төв', to_label: 'Яармаг, Нүхт', helpers: 1, cargo: 'Буйдан, хөргөгч, 10 хайрцаг. 5 давхар, лифттэй',
    distance_m: 14_200, from_lat: 47.9226, from_lng: 106.9391, to_lat: 47.8702, to_lng: 106.8203,
  },
  {
    from_label: 'Нарантуул зах', to_label: '3-р хороолол', helpers: 0, cargo: 'Шалны хулдаас, 6 боодол',
    distance_m: 8_100, from_lat: 47.9096, from_lng: 106.9497, to_lat: 47.9207, to_lng: 106.8724,
  },
  {
    from_label: '100 айл', to_label: 'Зайсан', helpers: 2, cargo: 'Айлын нүүдэл: ор, шүүгээ, угаалгын машин',
    distance_m: 7_300, from_lat: 47.9346, from_lng: 106.9195, to_lat: 47.8868, to_lng: 106.9120,
  },
];

/** The first order comes shortly after the driver goes on duty, the others follow. */
function openOrders() {
  if (!me || mine || !freeSince) return [];
  while (given < DEMO_ORDERS.length && Date.now() - freeSince > ORDER_AFTER_MS + given * NEXT_ORDER_AFTER_MS) {
    const order = DEMO_ORDERS[given++];
    const prices = TRIP_PRICES[me.vehicle_type];
    const extra = order.helpers * HELPER_PRICE;
    offered.push({
      ...order, id: ++lastId, created_at: new Date().toISOString(), away_m: 0,
      price_from: prices ? prices[0] + extra : null, price_to: prices ? prices[1] + extra : null,
    });
  }
  const away = (o: (typeof DEMO_ORDERS)[number]) =>
    Math.hypot((o.from_lat - position.lat) * 111_320, (o.from_lng - position.lng) * 74_600);
  return offered
    .map((o) => ({ ...o, away_m: Math.round(away(o as OpenOrder & (typeof DEMO_ORDERS)[number]) / 100) * 100 }))
    .sort((a, b) => a.away_m - b.away_m);
}

/** One customer calls a little after the driver goes on duty. */
function currentCall() {
  if (!call && freeSince && Date.now() - freeSince > CALL_AFTER_MS) {
    call = { id: ++lastId, created_at: new Date().toISOString() };
    days[29].calls += 1;
  }
  return call;
}

type Args = Record<string, any>;

const functions: Record<string, (args: Args) => unknown> = {
  fleet: () => {
    for (const t of others) {
      t.lat += (Math.random() - 0.5) * 0.001;
      t.lng += (Math.random() - 0.5) * 0.001;
    }
    const mine = me && me.status !== 'off' ? [{ id: ME, name: me.name, vehicle_type: me.vehicle_type, status: me.status, ...position }] : [];
    return [...others, ...mine];
  },
  set_status: (a) => setStatus(a.p_status),
  update_location: (a) => {
    position = { lat: a.p_lat, lng: a.p_lng };
    const open = currentCall();
    return open && Date.now() - Date.parse(open.created_at) > REMIND_AFTER_MS ? open.id : null;
  },
  open_orders: openOrders,
  take_order: (a) => {
    const order = offered.find((o) => o.id === a.p_order);
    if (!order) return;
    const { away_m, id, created_at, ...rest } = order as Required<OpenOrder>; // as the server answers
    mine = { ...rest, call_id: order.id, agreed: false, phone: '00000000' };
    offered = offered.filter((o) => o !== order);
    days[29].calls += 1;
  },
  my_order: () => (mine ? [mine] : []),
  answer_call: (a) => {
    if (mine?.call_id === a.p_call) mine = a.p_agreed ? { ...mine!, agreed: true } : null;
    else {
      call = null;
      freeSince = 0;
    }
    if (!a.p_agreed) return;
    days[29].agreed += 1;
    days[29].income += a.p_price ?? 0;
    setStatus('busy');
  },
  my_days: () => days,
  my_stats: (a) => {
    const recent = days.slice(-a.p_days);
    const sum = (key: 'calls' | 'agreed') => recent.reduce((total, d) => total + d[key], 0);
    return [{ calls: sum('calls'), agreed: sum('agreed'), free_minutes: recent.length * 215, rating: 4.8, ratings: 23 }];
  },
  save_profile: (a) => {
    savedAt = Date.now();
    me = {
      id: ME, name: a.p_name, phone: '+97699112233', vehicle_type: a.p_vehicle_type, vehicle_model: a.p_vehicle_model,
      plate: String(a.p_plate).replace(/\s/g, '').toUpperCase(), body: a.p_body, insured: a.p_insured, photo_path: null, approval: 'pending', review_note: null, status: 'off',
    };
  },
  report_message: () => null,
  open_ads: () => ads,
  call_ad: (a) => {
    const phone = `+976000001${String(a.p_ad).padStart(2, '0')}`; // starts with 00, so it belongs to nobody
    ads = ads.map((ad) => (ad.id === a.p_ad ? { ...ad, phone } : ad));
    return phone;
  },
  report_ad: () => null,
  delete_account: () => { me = null; },
};

function table(name: string, body: Args | null): unknown {
  if (name === 'vehicle_types') return types;
  if (name === 'calls') return currentCall() ? [call] : [];
  if (name === 'drivers') {
    if (me?.approval === 'pending' && Date.now() - savedAt > APPROVAL_MS) me = { ...me, approval: 'approved' };
    return me ? [me] : [];
  }
  if (name === 'messages' && body) {
    messages = [{ id: ++lastId, driver_id: ME, author_name: me?.name ?? '', body: body.body, created_at: new Date().toISOString() }, ...messages];
    return [messages[0]];
  }
  return name === 'messages' ? messages : [];
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data ?? null), { status, headers: { 'content-type': 'application/json' } });

const user = { id: ME, aud: 'authenticated', role: 'authenticated', phone: '97699112233', app_metadata: {}, user_metadata: {}, created_at: ago(0) };

export const DEMO_CODE = '123456';

/** Answers the requests the Supabase client would send over the network. */
export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const [, service, , name, detail] = new URL(String(input instanceof Request ? input.url : input)).pathname.split('/');
  if (service === 'auth') {
    if (name === 'verify' && JSON.parse(String(init?.body)).token !== DEMO_CODE) return json({ error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403);
    if (name === 'verify') return json({ access_token: 'e30.e30.demo', refresh_token: 'demo', token_type: 'bearer', expires_in: 365 * 86_400, user });
    return json(name === 'user' ? user : {});
  }
  if (service === 'storage') return json(init?.method === 'POST' && detail === 'list' ? [] : { Id: 'demo', Key: 'demo' });

  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  const data = name === 'rpc' ? functions[detail]?.(body ?? {}) : table(name, body);
  const one = new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object');
  if (!one || !Array.isArray(data)) return json(data);
  return data.length ? json(data[0]) : json({ code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows', hint: null }, 406);
}
