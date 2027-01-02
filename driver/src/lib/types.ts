export type Status = 'off' | 'free' | 'busy';

export type Driver = {
  id: string;
  name: string;
  phone: string;
  vehicle_type: string;
  vehicle_model: string;
  plate: string;
  body: string | null;
  insured: boolean | null;
  photo_path: string | null;
  approval: 'pending' | 'approved' | 'rejected' | 'blocked';
  review_note: string | null;
  status: Status;
};

/** Kinds of bed. The website shows the same names (web/lib/types.ts). */
export const BODIES = [
  { code: 'open', name: 'Задгай тэвштэй', detail: 'Дээрээ онгорхой, намхан хашлагатай' },
  { code: 'sided', name: 'Өндөр хашлагатай', detail: 'Дээрээ онгорхой, хажуу хашлага нь өндөр' },
  { code: 'tent', name: 'Тенттэй', detail: 'Тэвшийг брезентээр бүтээсэн' },
  { code: 'box', name: 'Бүхээгтэй', detail: 'Битүү хайрцаган тэвштэй' },
  { code: 'fridge', name: 'Хөргүүртэй', detail: 'Хөргөлттэй битүү тэвштэй' },
];
/** A dump truck has only its own kind of bed. */
export const hasBodyChoice = (type: string | null) => type !== null && type !== 'samosval';
export const insuredName = (insured: boolean) => (insured ? 'Даатгалтай' : 'Даатгалгүй');

/** Hidden types are no longer offered, but trucks registered with one still show its name. */
export type VehicleType = { code: string; name: string; active: boolean };

export type FleetTruck = { id: string; name: string; vehicle_type: string; status: Status; lat: number; lng: number };

export type Call = { id: number; created_at: string };

/** A dated cargo ad for a trip to or from the countryside. The phone comes once this driver has called about it. */
export type Ad = {
  id: number;
  name: string;
  from_place: string;
  from_detail: string;
  to_place: string;
  to_detail: string;
  load_date: string;
  cargo: string;
  vehicle_type: string | null;
  price: number | null;
  created_at: string;
  phone: string | null;
};

/** An order this driver could take. The customer's phone comes with taking it. */
export type OpenOrder = {
  id: number;
  created_at: string;
  from_label: string;
  to_label: string;
  away_m: number;
  distance_m: number;
  price_from: number | null;
  price_to: number | null;
  helpers: number;
  cargo: string;
};

/** The order this driver took: `agreed` is false until they have talked with the customer. */
export type MyOrder = Omit<OpenOrder, 'id' | 'created_at' | 'away_m'> & {
  call_id: number;
  agreed: boolean;
  phone: string;
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
};

/** A chat message. A voice message has an empty body and a recording instead. */
export type Message = {
  id: number;
  driver_id: string;
  author_name: string;
  body: string;
  created_at: string;
  group_id: number | null;
  audio_path: string | null;
  audio_seconds: number | null;
  audio_levels: number[] | null; // loudness over time, 0 to 100
  message_reactions: { driver_id: string; emoji: string }[];
};

/** The chat of all drivers has no id, name or list of members. */
export type ChatRoom = {
  id: number | null;
  name: string | null;
  emoji: string | null;
  owner_id: string | null;
  members: string[] | null;
  last_message: number | null;
};

export type ChatDriver = { id: string; name: string; vehicle_type: string };
