import { Finder } from "@/components/finder";
import { db } from "@/lib/server";
import type { VehicleType } from "@/lib/types";

export const dynamic = "force-dynamic";

async function vehicleTypes(): Promise<VehicleType[]> {
  const { data, error } = await db().from("vehicle_types").select("code, name, description, active").order("sort");
  if (error) throw new Error(error.message);
  return data;
}

export default async function Home() {
  return <Finder types={await vehicleTypes()} />;
}
