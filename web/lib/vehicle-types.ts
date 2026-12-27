import "server-only";
import { DEMO_TYPES } from "./demo";
import { db } from "./server";
import { ONLINE_DEMO, type VehicleType } from "./types";

export async function vehicleTypes(): Promise<VehicleType[]> {
  if (ONLINE_DEMO) return DEMO_TYPES;
  const { data, error } = await db().from("vehicle_types").select("code, name, description, active, price_from, price_to").order("sort");
  if (error) throw new Error(error.message);
  return data;
}
