import { Finder } from "@/components/finder";
import { DEMO_TYPES } from "@/lib/demo";
import { db } from "@/lib/server";
import { ONLINE_DEMO, type VehicleType } from "@/lib/types";

export const dynamic = "force-dynamic";

async function vehicleTypes(): Promise<VehicleType[]> {
  if (ONLINE_DEMO) return DEMO_TYPES;
  const { data, error } = await db().from("vehicle_types").select("code, name, description, active, price_from, price_to").order("sort");
  if (error) throw new Error(error.message);
  return data;
}

export default async function Home() {
  return <Finder types={await vehicleTypes()} />;
}
