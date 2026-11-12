const puppeteer = require('C:/Users/Utilisateur/Desktop/sendbid-v02/frontend/node_modules/puppeteer-core');
const fs = require('fs');
const path = require('path');

const BASE = 'http://127.0.0.1:8081';
const OUT = __dirname;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const tokSb = JSON.parse(fs.readFileSync(path.join(OUT, 'tok_sb.json'), 'utf8'));
const tokPb = JSON.parse(fs.readFileSync(path.join(OUT, 'tok_pb.json'), 'utf8'));

// [route, filename, token, user] — token null = page publique
const SENDBID = [
  ['/', 'sb_01_welcome', null],
  ['/login', 'sb_02_login', null],
  ['/signup', 'sb_03_signup', null],
  ['/forgot-password', 'sb_04_forgot', null],
  ['/verify-otp', 'sb_05_verify_otp', null],
  ['/onboarding', 'sb_06_onboarding', tokSb],
  ['/(tabs)', 'sb_07_home', tokSb],
  ['/(tabs)/wallet', 'sb_08_wallet', tokSb],
  ['/wallet/recharge', 'sb_09_recharge', tokSb],
  ['/wallet/withdraw', 'sb_10_withdraw', tokSb],
  ['/wallet/p2p', 'sb_11_p2p', tokSb],
  ['/wallet/request', 'sb_12_request', tokSb],
  ['/wallet/bank-transfer', 'sb_13_bank', tokSb],
  ['/wallet/cashin-agent', 'sb_14_cashin', tokSb],
  ['/(tabs)/transfers', 'sb_15_transfers', tokSb],
  ['/transfer/new', 'sb_16_transfer_new', tokSb],
  ['/transfer/recap', 'sb_17_transfer_recap', tokSb],
  ['/transfer/auction', 'sb_18_transfer_auction', tokSb],
  ['/scheduled-transfers', 'sb_19_scheduled', tokSb],
  ['/beneficiaries', 'sb_20_beneficiaries', tokSb],
  ['/beneficiaries/add', 'sb_21_benef_add', tokSb],
  ['/contacts', 'sb_22_contacts', tokSb],
  ['/contact-scan', 'sb_23_contact_scan', tokSb],
  ['/qrscan', 'sb_24_qrscan', tokSb],
  ['/sbtag', 'sb_25_sbtag', tokSb],
  ['/payment-methods', 'sb_26_paymethods', tokSb],
  ['/payment-methods/add-card', 'sb_27_add_card', tokSb],
  ['/notifications', 'sb_28_notifs', tokSb],
  ['/notifications-settings', 'sb_29_notif_settings', tokSb],
  ['/(tabs)/profile', 'sb_30_profile', tokSb],
  ['/personal-info', 'sb_31_persinfo', tokSb],
  ['/security', 'sb_32_security', tokSb],
  ['/change-pin', 'sb_33_changepin', tokSb],
  ['/change-password', 'sb_34_changepwd', tokSb],
  ['/sessions', 'sb_35_sessions', tokSb],
  ['/kyc', 'sb_36_kyc', tokSb],
  ['/kyc/tier1', 'sb_37_kyc1', tokSb],
  ['/kyc/tier2', 'sb_38_kyc2', tokSb],
  ['/documents', 'sb_39_documents', tokSb],
  ['/limits', 'sb_40_limits', tokSb],
  ['/loyalty', 'sb_41_loyalty', tokSb],
  ['/referral', 'sb_42_referral', tokSb],
  ['/ratings', 'sb_43_ratings', tokSb],
  ['/support', 'sb_44_support', tokSb],
  ['/support-chat', 'sb_45_support_chat', tokSb],
  ['/disputes', 'sb_46_disputes', tokSb],
  ['/legal', 'sb_47_legal', tokSb],
  ['/settings', 'sb_48_settings', tokSb],
  ['/preferences', 'sb_49_prefs', tokSb],
  ['/receipts', 'sb_50_receipts', tokSb],
  ['/operations', 'sb_51_operations', tokSb],
];

const PAYBID = [
  ['/paybid/login', 'pb_01_login', null],
  ['/paybid/signup', 'pb_02_signup', null],
  ['/paybid/(tabs)', 'pb_03_home', tokPb],
  ['/paybid/(tabs)/auctions', 'pb_04_auctions', tokPb],
  ['/paybid/(tabs)/transfers', 'pb_05_transfers', tokPb],
  ['/paybid/(tabs)/wallet', 'pb_06_wallet', tokPb],
  ['/paybid/(tabs)/earnings', 'pb_07_earnings', tokPb],
  ['/paybid/(tabs)/account', 'pb_08_account', tokPb],
  ['/paybid/(tabs)/profile', 'pb_09_profile', tokPb],
  ['/paybid/scan', 'pb_10_scan', tokPb],
  ['/paybid/cash', 'pb_11_cash', tokPb],
  ['/paybid/cash-recharge', 'pb_12_cashrecharge', tokPb],
  ['/paybid/float', 'pb_13_float', tokPb],
  ['/paybid/movements', 'pb_14_movements', tokPb],
  ['/paybid/agency/cashin', 'pb_15_agcashin', tokPb],
  ['/paybid/agency/cashout', 'pb_16_agcashout', tokPb],
  ['/paybid/agency/guichets', 'pb_17_guichets', tokPb],
  ['/paybid/agency-ops', 'pb_18_agops', tokPb],
  ['/paybid/loan-request', 'pb_19_loan', tokPb],
];

// Tape le PIN 123456 dans le PinGate s'il est affiché, puis Valider
async function unlockPin(page) {
  const hasLock = await page.evaluate(() =>
    document.body.innerText.includes('App verrouillée'));
  if (!hasLock) return;
  const clickText = async (txt) => page.evaluate((t) => {
    const els = [...document.querySelectorAll('div')];
    const hit = els.filter(e => e.textContent.trim() === t).pop();
    if (hit) { hit.click(); return true; }
    return false;
  }, txt);
  for (const d of ['1','2','3','4','5','6']) {
    await clickText(d);
    await new Promise(r => setTimeout(r, 150));
  }
  await clickText('Valider');
  // attend que le lock disparaisse (vérification PIN côté API, jusqu'à 10s)
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 500));
    const still = await page.evaluate(() =>
      document.body.innerText.includes('App verrouillée'));
    if (!still) break;
  }
  await new Promise(r => setTimeout(r, 800));
}

async function shoot(browser, route, file, auth) {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2 });
    // seed auth before app JS runs
    if (auth) {
      await page.evaluateOnNewDocument((t, u) => {
        localStorage.setItem('sb_token', t);
        localStorage.setItem('sb_user', u);
      }, auth.access_token, JSON.stringify(auth.user));
    }
    await page.goto(BASE + route, { waitUntil: 'networkidle2', timeout: 25000 });
    await new Promise(r => setTimeout(r, 2500));
    if (auth) await unlockPin(page);
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: path.join(OUT, file + '.png') });
    console.log('OK', file);
  } catch (e) {
    console.log('FAIL', file, e.message.slice(0, 90));
    try { await page.screenshot({ path: path.join(OUT, file + '.png') }); } catch {}
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'],
  });
  for (const [r, f, a] of SENDBID) await shoot(browser, r, f, a);
  for (const [r, f, a] of PAYBID) await shoot(browser, r, f, a);
  await browser.close();
  console.log('DONE');
})();
