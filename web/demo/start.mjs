// npm run demo: the website with invented data, no Supabase account needed.
import { exec, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { fileURLToPath } from "node:url";
import { startBackend } from "./backend.mjs";
import { ADMIN, SMS_CODE } from "./data.mjs";

const BACKEND_PORT = 54329; // not 54321, so a real local Supabase can run beside it
const SITE = "http://localhost:3000";
const web = fileURLToPath(new URL("..", import.meta.url));
/** This computer's address on the network it uses for the internet. Nothing is sent: UDP only picks the route. */
const lanAddress = () =>
  new Promise((resolve, reject) => {
    const socket = createSocket("udp4").once("error", reject);
    socket.connect(53, "1.1.1.1", () => {
      resolve(socket.address().address);
      socket.close();
    });
  });

// --phone also opens the demo to other devices on the same network. Without it, only this computer can reach it.
const phone = process.argv.includes("--phone");
const address = phone ? await lanAddress() : "localhost";
const SITES = phone ? [SITE, `http://${address}:3000`] : [SITE];
const secretKey = randomBytes(16).toString("hex");

console.log("Туршилтын өгөгдлийн санг бэлдэж байна…");
try {
  await startBackend({ port: BACKEND_PORT, sites: SITES, secretKey });
} catch (error) {
  if (error.code !== "EADDRINUSE") throw error;
  console.log(`Аль хэдийн ажиллаж байна: ${SITE}`);
  process.exit(1);
}

// These win over .env.local, so the demo never touches a real database.
const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", phone ? "0.0.0.0" : "localhost", "-p", "3000"], {
  cwd: web,
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: `http://${address}:3000/demo-backend`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "demo",
    SUPABASE_SECRET_KEY: secretKey,
    NEXT_PUBLIC_DEMO_CODE: SMS_CODE,
    DEMO_BACKEND: `http://127.0.0.1:${BACKEND_PORT}`,
    LAN_ADDRESS: phone ? address : "",
  },
});
site.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => site.kill());

console.log(`
  Вебсайт:  ${SITE}${phone ? `
  Утаснаас: ${SITES[1]}   (ижил Wi-Fi дээр)` : ""}
  Админ:    ${SITE}/admin   (${ADMIN.email} / ${ADMIN.password})
  Зогсоох:  Ctrl+C
`);

// TeeverHub.cmd passes --open: show the site in the browser once it answers.
if (process.argv.includes("--open")) {
  const ready = () => fetch(SITE).then((r) => r.ok, () => false);
  while (!(await ready())) await new Promise((resolve) => setTimeout(resolve, 1000));
  exec(`start "" "${SITE}"`);
}
