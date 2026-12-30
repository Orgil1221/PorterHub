import { randomBytes } from "node:crypto";

// Invented drivers, calls and complaints. "papers" wait for the admin's check. The phone numbers start with 00, so they cannot belong to anyone.
export const ADMIN = { email: "admin@teeverhub.test", password: randomBytes(4).toString("hex") }; // new at each start
export const SMS_CODE = "123456"; // customers sign in with it: the demo sends no SMS

const D = (name, type, model, plate, more = {}) => ({ name, type, model, plate, ...more });
export const DRIVERS = [
  D("Бат-Эрдэнэ", "porter", "Hyundai Porter II", "1234УБА", { body: "box", insured: true, verified: true, ratings: [5, 5, 4] }),
  D("Ганболд", "bongo", "Kia Bongo III", "5678УБЕ", { body: "open", insured: false, papers: true, ratings: [4, 5] }),
  D("Дорж", "porter", "Hyundai Porter", "2468УНА", { body: "tent", insured: false, ratings: [5] }),
  D("Мөнхбаяр", "mayati", "Mitsubishi Canter", "1357УБМ", { body: "box", insured: true, verified: true, ratings: [4, 3, 5, 5] }),
  D("Тэмүүлэн", "bongo", "Kia Bongo", "8642УНЯ", { body: "sided", insured: false }),
  D("Энхбаяр", "porter", "Hyundai Porter II", "9753УБЧ", { body: "open", insured: true, verified: true, ratings: [5, 4] }),
  D("Сүхбат", "mayati", "Isuzu Elf", "3141УБР", { body: "fridge", insured: true }),
  D("Отгонбаяр", "porter", "Hyundai Porter", "2718УКТ", { body: "open", insured: false, ratings: [3] }),
  D("Лхагва", "bongo", "Kia Bongo III", "1618УБИ", { body: "box", insured: false, status: "busy" }),
  D("Нямдорж", "porter", "Hyundai Porter II", "4321УБД", { body: "box", insured: true, papers: true, approval: "pending" }),
  D("Болд", "mayati", "Hino Dutro", "8765УНБ", { body: "tent", insured: false, approval: "pending" }),
  D("Цэрэн", "porter", "", "0001УБА", { approval: "rejected", note: "Улсын дугаар зурган дээр харагдахгүй байна" }),
  D("Пүрэв", "bongo", "Kia Bongo", "0002УБА", { approval: "blocked" }),
  D("Эрдэнэбат", "amjirgaa", "Subaru Sambar", "1122УБВ", { body: "open", insured: false, verified: true, ratings: [5, 4] }),
  D("Алтангэрэл", "amjirgaa", "Daihatsu Hijet", "3344УНГ", { body: "box", insured: false }),
  D("Батсайхан", "kran", "Hyundai Mighty", "5566УБК", { body: "open", insured: true, verified: true, ratings: [5, 5] }),
  D("Гантулга", "tonn5", "Hyundai Mega Truck", "7788УБТ", { body: "tent", insured: true, ratings: [4] }),
  D("Чулуунбат", "samosval", "Howo", "9900УБЛ", { insured: false }),
  D("Баярсайхан", "shlanz", "", "1212УБШ", { body: "open", insured: true, ratings: [5] }),
];

// Cargo ads: days from today, then the loading details.
const A = (days, to_place, to_detail, cargo, name, more = {}) => ({ days, from_place: "Улаанбаатар", from_detail: "", to_place, to_detail, cargo, name, vehicle_type: null, price: null, ...more });
export const ADS = [
  A(1, "Дархан-Уул", "Дархан сум", "Хөргөгч, угаалгын машин, 6 хайрцаг", "Сараа", { from_detail: "Баянгол, 3-р хороолол", vehicle_type: "porter", price: 250000 }),
  A(3, "Өвөрхангай", "Арвайхээр", "Барилгын материал, 3 тонн орчим", "Батбаяр", { from_detail: "100 айл", vehicle_type: "mayati" }),
  A(6, "Хөвсгөл", "Мөрөн", "Айлын нүүдэл: гэрийн тавилга, 1 тонн орчим", "Оюунаа", { from_detail: "Баянзүрх, 13-р хороолол", vehicle_type: "bongo", price: 900000 }),
  A(8, "Дорнод", "Чойбалсан", "Дэлгүүрийн бараа, 40 хайрцаг", "Нараа", { from_detail: "Нарантуул зах" }),
  { ...A(9, "Улаанбаатар", "Сонгинохайрхан", "Ноос, 2 тонн", "Дамдин", { vehicle_type: "mayati", price: 700000 }), from_place: "Төв", from_detail: "Лүн сум" },
];

export const REPORTS = [[7, "Тохирсон цагаасаа хоёр цаг хоцорсон."]];
export const MESSAGES = [
  [0, "Сайн байна уу, өнөөдөр Нарантуул орчимд ачаа их байна."],
  [7, "Зах дээрх бүх ачааг би авна шүү, та нар бүү ойрт!", [0, 1]],
];
