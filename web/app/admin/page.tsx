import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Admin } from "@/components/admin";
import { ONLINE_DEMO } from "@/lib/types";

export const metadata: Metadata = { title: "Админ | TeeverHub", robots: { index: false } };

export default function AdminPage() {
  if (ONLINE_DEMO) notFound();
  return <Admin />;
}
