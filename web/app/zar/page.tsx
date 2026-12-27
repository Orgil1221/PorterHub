import type { Metadata } from "next";
import { Ads } from "@/components/ads";
import { vehicleTypes } from "@/lib/vehicle-types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Орон нутгийн ачааны зар | TeeverHub",
  description: "Улаанбаатар, орон нутгийн хооронд ачаа явуулах өдрөө зарлаарай. Жолооч нар өөрсдөө залгана.",
};

export default async function AdsPage() {
  return <Ads types={await vehicleTypes()} />;
}
