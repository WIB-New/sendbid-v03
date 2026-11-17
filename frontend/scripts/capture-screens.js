// Capture d'écrans réels de l'app Expo Web via puppeteer-core + Chrome système.
// Usage : node scripts/capture-screens.js <variant> <baseUrl> <sessionJson> <outDir> <routesFile>
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const os = require("os");

const [, , variant = "sendbid", baseUrl = "http://localhost:8081", sessionFile, outDir, routesFile] = process.argv;
const session = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
const routes = fs.readFileSync(routesFile, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

function findChrome() {
  const cands = [
    path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ];
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: "new",
    args: ["--disable-web-security", "--hide-scrollbars", "--force-device-scale-factor=2",
           `--user-data-dir=${path.join(os.tmpdir(), "wf-capture-" + variant + "-" + Date.now())}`],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  });
  const page = await browser.newPage();
  // Injecte la session AVANT le chargement de l'app (AsyncStorage web = localStorage)
  // NOAUTH=1 → contexte vierge (écrans de login/signup)
  if (process.env.NOAUTH !== "1") {
    await page.evaluateOnNewDocument((sess) => {
      try {
        localStorage.setItem("sb_token", sess.token);
        localStorage.setItem("sb_user", JSON.stringify(sess.user));
      } catch (e) {}
    }, session);
  }

  let ok = 0, ko = 0;
  for (let i = 0; i < routes.length; i++) {
    const [file, route] = routes[i].split("|").map((s) => s.trim());
    const url = `${baseUrl}${route}`;
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
      // SSR Expo peut prendre ~45s sur le 1er hit de chaque route ; on attend le rendu RN
      try {
        await page.waitForSelector("#root > *", { timeout: 90000 });
      } catch {}
      await new Promise((r) => setTimeout(r, 6000));
      // Ferme d'éventuelles modales de notification/permission
      await page.keyboard.press("Escape").catch(() => {});
      await new Promise((r) => setTimeout(r, 300));
      const out = path.join(outDir, `${String(i + 1).padStart(2, "0")}_${file}.png`);
      await page.screenshot({ path: out });
      ok++;
      console.log(`OK ${i + 1}/${routes.length} ${route}`);
    } catch (e) {
      ko++;
      console.log(`KO ${route} :: ${e.message.slice(0, 120)}`);
    }
  }
  await browser.close();
  console.log(`DONE ok=${ok} ko=${ko}`);
})();
