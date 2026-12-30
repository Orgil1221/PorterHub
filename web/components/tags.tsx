import { BODIES, insuredName, type Truck } from "@/lib/types";

const Shield = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2 4 5v6.5c0 4.8 3.3 8.9 8 10.5 4.7-1.6 8-5.7 8-10.5V5z" />
    <path className="check" d="m8.3 12 2.6 2.6 4.8-5" />
  </svg>
);

const Verified = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path className="check" d="m7.6 12.2 3 3 5.8-6" />
  </svg>
);

/** Whether the driver is verified, and the bed and insurance as far as they have said. `explain` adds what they mean. */
export function Tags({ truck, explain }: { truck: Pick<Truck, "body" | "insured" | "verified">; explain?: boolean }) {
  const body = truck.body ? BODIES[truck.body] : undefined;
  const { insured, verified } = truck;
  if (!verified && !body && insured === null) return null;
  return (
    <div className="tags">
      <div>
        {verified && (
          <span className="verified">
            <Verified />
            Баталгаажсан
          </span>
        )}
        {body && <span>{body.name}</span>}
        {insured !== null && (
          <span className={insured ? "good" : undefined}>
            {insured && <Shield />}
            {insuredName(insured)}
          </span>
        )}
      </div>
      {explain && <p>{[verified && "Жолоочийн үнэмлэх, машины гэрчилгээг TeeverHub шалгасан.", body?.detail, insured && "Даатгалын мэдээллийг жолооч өөрөө оруулсан."].filter(Boolean).join(" ")}</p>}
    </div>
  );
}
