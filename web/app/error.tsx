"use client";

export default function ErrorPage() {
  return (
    <main className="page">
      <h1>Түр ажиллахгүй байна</h1>
      <p>Сервертэй холбогдож чадсангүй. Хэдэн минутын дараа дахин оролдоно уу.</p>
      <button className="primary" onClick={() => location.reload()}>
        Дахин оролдох
      </button>
    </main>
  );
}
