import type { Metadata } from "next";
import { Admin } from "@/components/admin";

export const metadata: Metadata = { title: "Админ | TeeverHub", robots: { index: false } };

export default function AdminPage() {
  return <Admin />;
}
