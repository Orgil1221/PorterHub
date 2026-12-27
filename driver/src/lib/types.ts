export type Status = 'off' | 'free' | 'busy';

export type Driver = {
  id: string;
  name: string;
  phone: string;
  vehicle_type: string;
  vehicle_model: string;
  plate: string;
  photo_path: string | null;
  approval: 'pending' | 'approved' | 'rejected' | 'blocked';
  review_note: string | null;
  status: Status;
};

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

export type Message = { id: number; driver_id: string; author_name: string; body: string; created_at: string };
