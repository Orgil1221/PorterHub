import { BODIES, insuredName, type Truck } from "@/lib/types";

/** The truck's bed and insurance, as far as the driver has said. `explain` adds what they mean. */
export function Tags({ truck, explain }: { truck: Pick<Truck, "body" | "insured">; explain?: boolean }) {
  const body = truck.body ? BODIES[truck.body] : undefined;
  const { insured } = truck;
  if (!body && insured === null) return null;
  return (
    <div className="tags">
      <div>
        {body && <span>{body.name}</span>}
        {insured !== null && <span className={insured ? "good" : undefined}>{insuredName(insured)}</span>}
      </div>
      {explain && <p>{[body?.detail, insured && "Даатгалын мэдээллийг жолооч өөрөө оруулсан."].filter(Boolean).join(" ")}</p>}
    </div>
  );
}
