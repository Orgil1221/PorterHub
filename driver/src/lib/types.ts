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

export type Message = { id: number; driver_id: string; author_name: string; body: string; created_at: string };
