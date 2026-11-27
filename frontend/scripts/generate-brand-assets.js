const fs = require("node:fs");
const path = require("node:path");
const puppeteer = require("puppeteer-core");

const browserPath = process.env.BROWSER_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((candidate) => fs.existsSync(candidate));

function mark(brand, kind) {
  const background = brand === "paybid"
    ? ["#54280f", "#6E380F", "#B1581E", "#FFA500"]
    : ["#2D7DFF", "#22C4E8", "#2FDFB0", "#5CE1A6"];
  const tile = kind === "icon" || kind === "favicon";
  const notification = kind === "notification";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
    <defs>
      <linearGradient id="bg" x2="1" y2="1">${background.map((color, i) => `<stop offset="${i / 3}" stop-color="${color}"/>`).join("")}</linearGradient>
      <linearGradient id="top" x2="1" y2="1"><stop stop-color="#E0F7FF"/><stop offset="1" stop-color="#5ED4FF"/></linearGradient>
      <linearGradient id="left" x2="1" y2="1"><stop stop-color="#1D5AD6"/><stop offset="1" stop-color="#0F3FA8"/></linearGradient>
      <linearGradient id="right" x2="1" y2="1"><stop stop-color="#4AB8E8"/><stop offset="1" stop-color="#2A8DD1"/></linearGradient>
      <linearGradient id="center" x2="1" y2="1"><stop stop-color="#BFE9FA"/><stop offset="1" stop-color="#6FC7F5"/></linearGradient>
    </defs>
    ${tile ? `<rect width="64" height="64" rx="${kind === "icon" ? 0 : 14}" fill="url(#bg)"/>` : ""}
    ${notification ? '<path d="M18 28L32 18L46 28L32 50Z" fill="white"/>' : `<path d="M18 28L32 18L46 28L38 28L32 22L26 28Z" fill="url(#top)"/>
    <path d="M18 28L32 50L26 28Z" fill="url(#left)"/>
    <path d="M46 28L32 50L38 28Z" fill="url(#right)"/>
    <path d="M26 28L32 50L38 28Z" fill="url(#center)"/>
    <path d="M26 28L32 22L38 28Z" fill="white" fill-opacity=".5"/>`}
  </svg>`;
}

async function main() {
  if (!browserPath) throw new Error("Set BROWSER_PATH to an installed Chrome or Chromium executable.");
  const browser = await puppeteer.launch({ executablePath: browserPath, headless: true });
  try {
    const page = await browser.newPage();
    for (const brand of ["sendbid", "paybid"]) {
      for (const [kind, size] of [["icon", 1024], ["adaptive", 1024], ["splash", 512], ["favicon", 64], ["notification", 96]]) {
        await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
        await page.setContent(`<html><body style="margin:0;background:transparent;width:${size}px;height:${size}px">${mark(brand, kind)}</body></html>`);
        const output = path.resolve(__dirname, "../assets/images", `${brand}-${kind}.png`);
        await page.screenshot({ path: output, omitBackground: kind !== "icon" });
        console.log(path.basename(output));
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
