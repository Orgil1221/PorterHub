import { Finder } from "@/components/finder";
import { vehicleTypes } from "@/lib/vehicle-types";

export const dynamic = "force-dynamic";

export default async function Home() {
  return <Finder types={await vehicleTypes()} />;
}
