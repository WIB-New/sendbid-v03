const { spawn, execSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = process.argv[2] || 8087;
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || "https://sendbid.51-195-109-156.sslip.io";
const TARGET = `http://localhost:${PORT}/paybid`;
const USER_DATA_DIR = path.join(os.tmpdir(), `paybid-chrome-preview-${PORT}`);

const env = {
  ...process.env,
  APP_VARIANT: "paybid",
  EXPO_PUBLIC_APP_VARIANT: "paybid",
  EXPO_PUBLIC_BACKEND_URL: BACKEND_URL,
  EXPO_OFFLINE: "1",
};

function log(msg) {
  console.log(`[preview-paybid] ${msg}`);
}

function killPort(port) {
  try {
    log(`Libération du port ${port}...`);
    execSync(
      `powershell -Command "Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }; exit 0"`,
      { stdio: "ignore" }
    );
  } catch {
    // rien à tuer ou pas les droits
  }
}

function findChrome() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
    `C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe`,
    `C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe`,
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  try {
    return execSync("where chrome", { encoding: "utf8" }).trim().split("\r\n")[0];
  } catch {
    return null;
  }
}

function waitForServer(port) {
  return new Promise((resolve) => {
    let attempts = 0;
    const maxAttempts = 600;
    const interval = setInterval(() => {
      http
        .get(`http://localhost:${port}/paybid`, (res) => {
          if (res.statusCode === 200) {
            clearInterval(interval);
            resolve(true);
          }
        })
        .on("error", () => {});
      attempts++;
      if (attempts >= maxAttempts) {
        clearInterval(interval);
        resolve(false);
      }
    }, 1000);
  });
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error("Google Chrome introuvable. Installez Chrome ou lancez le serveur manuellement.");
    process.exit(1);
  }

  killPort(PORT);

  log(`Démarrage du serveur Expo Web Paybid sur le port ${PORT}...`);
  const expo = spawn("npx", ["expo", "start", "--web", "--port", String(PORT), "--offline"], {
    cwd: path.resolve(__dirname, ".."),
    env,
    stdio: "inherit",
    shell: true,
  });

  log("Attente du serveur (bundling initial, cela peut prendre 1 à 2 min)...");
  const ready = await waitForServer(PORT);
  if (!ready) {
    console.error("Le serveur n'a pas démarré dans le temps imparti.");
    expo.kill();
    process.exit(1);
  }

  log(`Serveur prêt. Ouverture de Chrome CORS-disabled vers ${TARGET}`);
  spawn(
    chrome,
    [
      "--disable-web-security",
      "--disable-site-isolation-trials",
      `--user-data-dir=${USER_DATA_DIR}`,
      TARGET,
    ],
    { detached: true, stdio: "ignore" }
  );

  log("Chrome ouvert. Vous pouvez vous connecter à Paybid.");

  process.on("SIGINT", () => {
    expo.kill();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    expo.kill();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
