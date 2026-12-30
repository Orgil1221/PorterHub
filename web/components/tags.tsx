import { BODIES, insuredName, type Truck } from "@/lib/types";

const Shield = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2 4 5v6.5c0 4.8 3.3 8.9 8 10.5 4.7-1.6 8-5.7 8-10.5V5z" />
    <path className="check" d="m8.3 12 2.6 2.6 4.8-5" />
  </svg>
);

/** The truck's bed and insurance, as far as the driver has said. `explain` adds what they mean. */
export function Tags({ truck, explain }: { truck: Pick<Truck, "body" | "insured">; explain?: boolean }) {
  const body = truck.body ? BODIES[truck.body] : undefined;
  const { insured } = truck;
  if (!body && insured === null) return null;
  return (
    <div className="tags">
      <div>
        {body && <span>{body.name}</span>}
        {insured !== null && (
          <span className={insured ? "good" : undefined}>
            {insured && <Shield />}
            {insuredName(insured)}
          </span>
        )}
      </div>
      {explain && <p>{[body?.detail, insured && "Даатгалын мэдээллийг жолооч өөрөө оруулсан."].filter(Boolean).join(" ")}</p>}
    </div>
  );
}
