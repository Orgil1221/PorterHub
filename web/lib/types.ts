/** Hidden types are no longer offered, but trucks registered with one still show its name. */
export type VehicleType = { code: string; name: string; active: boolean };

export type Truck = {
  id: string;
  name: string;
  vehicle_type: string;
  vehicle_model: string;
  photo: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  rating: number | null;
  ratings: number;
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
  photo: string | null;
  approval: Approval;
  status: "off" | "free" | "busy";
  created_at: string;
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
};
