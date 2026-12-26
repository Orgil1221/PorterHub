// TeeverHub-supabase.cmd: the website with the real database named in .env.local.
import { exec, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SITE = "http://localhost:3000";
const web = fileURLToPath(new URL("..", import.meta.url));
try {
  process.loadEnvFile(`${web}.env.local`);
} catch {
  // Reported below as missing values.
}
const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"].filter((k) => !process.env[k]);
if (missing.length) {
  console.log(`web\\.env.local файлд дутуу байна: ${missing.join(", ")}`);
  process.exit(1);
}
if (await fetch(SITE).then(() => true, () => false)) {
  console.log(`${SITE} дээр өөр хувилбар ажиллаж байна. Эхлээд түүний цонхыг хаана уу.`);
  process.exit(1);
}
const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "localhost", "-p", "3000"], { cwd: web, stdio: "inherit" });
site.on("exit", (code) => process.exit(code ?? 0));
while (!(await fetch(SITE).then(() => true, () => false))) await new Promise((resolve) => setTimeout(resolve, 1000));
exec(`start "" "${SITE}"`);
