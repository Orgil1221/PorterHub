import type { Metadata } from "next";
import { Brand } from "@/components/brand";

export const metadata: Metadata = { title: "Жолооч болох | TeeverHub" };

export default function DriverPage() {
  const app = process.env.NEXT_PUBLIC_DRIVER_APP_URL;
  return (
    <main className="page">
      <Brand home />
      <h1>Сул зогсохын оронд дуудлага ав</h1>
      <p>Аппаа нээгээд &quot;Сул&quot; гэж тэмдэглэхэд ойрхон байгаа хэрэглэгчид таныг газрын зураг дээр хараад шууд залгана.</p>
      <ol className="steps">
        <li>Android апп суулгаж, утасны дугаараараа нэвтэрнэ.</li>
        <li>Нэр, машины төрөл, улсын дугаар, зургаа оруулна.</li>
        <li>Бид мэдээллийг шалгаж зөвшөөрсний дараа ажиллаж эхэлнэ.</li>
      </ol>
      {app ? (
        <a className="primary" href={app}>
          Апп татах
        </a>
      ) : (
        <p className="notice">Апп удахгүй гарна.</p>
      )}
    </main>
  );
}
