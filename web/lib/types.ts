import pictures from "./truck-pictures.json";

/** Shown online with invented drivers and no database. See lib/demo.ts. */
export const ONLINE_DEMO = process.env.NEXT_PUBLIC_ONLINE_DEMO === "1";

const DRAWN = ["porter", "bongo", "amjirgaa", "mayati", "kran", "tonn5", "samosval", "shlanz"];
/** Which of the drawn trucks in public/trucks stands for this type. Types added by an admin look like a Porter. */
export const truckModel = (type: string) => (DRAWN.includes(type) ? type : "porter");
/** Address of a truck's picture: its directions seen from above (""), those for the tilted map ("-3d"), or the one for lists. */
export const truckPicture = (type: string, kind: "" | "-3d" | "-photo") => `/trucks/${truckModel(type)}${kind}.webp?v=${pictures.version}`;

/** Kinds of bed, in the driver app's words (driver/src/lib/types.ts), with what each means for the customer. */
export const BODIES: Record<string, { name: string; detail: string }> = {
  open: { name: "Задгай тэвштэй", detail: "Дээрээ онгорхой, намхан хашлагатай." },
  sided: { name: "Өндөр хашлагатай", detail: "Дээрээ онгорхой, хажуу хашлага нь өндөр." },
  tent: { name: "Тенттэй", detail: "Тэвшийг брезентээр бүтээсэн." },
  box: { name: "Бүхээгтэй", detail: "Битүү хайрцаган тэвштэй, бороо, тоосноос хамгаална." },
  fridge: { name: "Хөргүүртэй", detail: "Хөргөлттэй битүү тэвштэй, хүнс тээвэрлэхэд тохирно." },
};
export const insuredName = (insured: boolean) => (insured ? "Даатгалтай" : "Даатгалгүй");

/** Hidden types are no longer offered, but trucks registered with one still show its name. */
export type VehicleType = {
  code: string;
  name: string;
  description: string;
  active: boolean;
  /** What one trip usually costs, in tugrik. Null where it is agreed with the driver. */
  price_from: number | null;
  price_to: number | null;
};

export type Truck = {
  id: string;
  name: string;
  vehicle_type: string;
  vehicle_model: string;
  /** A key of BODIES. Null where the driver has not said. */
  body: string | null;
  /** The driver's own word: nobody checks it. */
  insured: boolean | null;
  /** An admin compared the driving licence and vehicle certificate with the profile. */
  verified: boolean;
  photo: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  rating: number | null;
  ratings: number;
};

/** The truck the customer agreed with, followed until the job ends. */
export type MyTruck = Omit<Truck, "rating" | "ratings" | "body" | "insured" | "verified"> & { phone: string; plate: string };

/** An order left for the drivers nearby: waiting, held by a driver who is about to call, or not taken in time. */
export type CustomerOrder = {
  id: number;
  state: "open" | "held" | "expired";
  vehicle_type: string;
  from_label: string;
  to_label: string;
  distance_m: number;
  price_from: number | null;
  price_to: number | null;
  helpers: number;
  /** Free drivers who can see it now. */
  drivers: number;
  driver: { name: string; phone: string; plate: string; vehicle_model: string } | null;
};

export type Job = { id: number; name: string; vehicle_type: string };

export type Approval = "pending" | "approved" | "rejected" | "blocked";

export type AdminDriver = {
  id: string;
  name: string;
  phone: string;
  vehicle_type: string;
  vehicle_model: string;
  plate: string;
  body: string | null;
  insured: boolean | null;
  photo: string | null;
  approval: Approval;
  review_note: string | null;
  status: "off" | "free" | "busy";
  created_at: string;
  documents: { state: "pending" | "verified" | "rejected"; submitted_at: string } | null;
};

/** Photos waiting for a decision. The links work for a few minutes. */
export type AdminDocuments = {
  submitted_at: string;
  license: string | null;
  certificate: string | null;
  driver: Pick<AdminDriver, "id" | "name" | "phone" | "vehicle_type" | "vehicle_model" | "plate" | "approval">;
};

export type AdminReport = {
  id: number;
  reason: string;
  created_at: string;
  driver: { id: string; name: string; phone: string; plate: string; approval: Approval };
};

export type AdminMessage = {
  id: number;
  body: string;
  created_at: string;
  reports: number;
  driver_id: string;
  name: string;
  phone: string;
  plate: string;
  approval: Approval;
};

export type AdminSummary = {
  pending: number;
  approved: number;
  free_now: number;
  busy_now: number;
  calls_today: number;
  agreed_today: number;
  calls_week: number;
  agreed_week: number;
  reports: number;
  messages: number;
  documents: number;
};

/** A dated cargo ad, as everyone sees it: without the name and number of who posted it. */
export type Ad = {
  id: number;
  from_place: string;
  from_detail: string;
  to_place: string;
  to_detail: string;
  load_date: string;
  cargo: string;
  vehicle_type: string | null;
  price: number | null;
};

/** With how many drivers asked for the number. */
export type MyAd = Ad & { state: "open" | "closed" | "removed" | "past"; calls: number };

export type AdminAd = Ad & { name: string; phone: string; created_at: string; calls: number; reports: number };
