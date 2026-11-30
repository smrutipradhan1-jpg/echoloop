// Loop Pass subscriptions (RevenueCat) and interstitial ads (AdMob).
// On the web (npm run dev) there is no store, so it runs a clearly labelled demo mode instead.
import { Capacitor } from '@capacitor/core';
import { Purchases, LOG_LEVEL } from '@revenuecat/purchases-capacitor';
import { AdMob, AdmobConsentStatus } from '@capacitor-community/admob';
import { config } from './config.js';

const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'
const native = platform === 'ios' || platform === 'android';
const DEMO_KEY = 'echoloop-demo-pass';
const listeners = new Set();

let pass = false;
let pkgs = {}; // { year: PurchasesPackage, month: PurchasesPackage }
let adsReady = false;
let lastAdAt = 0;

const emit = () => listeners.forEach((fn) => fn());
const fromInfo = (info) => {
  pass = !!info?.entitlements?.active?.[config.entitlement];
  emit();
};

function demoPass() {
  try {
    const d = JSON.parse(localStorage.getItem(DEMO_KEY));
    return d && (d.sub || d.until > Date.now()) ? d : null;
  } catch { return null; }
}

async function initBilling() {
  const apiKey = config.rcKeys[platform];
  if (!apiKey || apiKey.includes('xxxx')) {
    console.warn('[Echoloop] RevenueCat key missing for', platform, '- purchases disabled.');
    return;
  }
  await Purchases.setLogLevel({ level: import.meta.env.DEV ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN });
  await Purchases.configure({ apiKey });
  await Purchases.addCustomerInfoUpdateListener(fromInfo);
  const { customerInfo } = await Purchases.getCustomerInfo();
  fromInfo(customerInfo);
  const offerings = await Purchases.getOfferings();
  const list = offerings.current?.availablePackages || [];
  for (const [plan, id] of Object.entries(config.packages)) {
    const p = list.find((x) => x.identifier === id);
    if (p) pkgs[plan] = p;
  }
  emit();
}

async function initAds() {
  await AdMob.initialize({ initializeForTesting: config.ads.testing });
  // Google's consent form (required for EEA/UK players before personalised ads).
  try {
    const info = await AdMob.requestConsentInfo();
    if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
  } catch (e) { console.warn('[Echoloop] consent', e); }
  // Apple's App Tracking Transparency prompt.
  if (platform === 'ios') {
    try {
      const { status } = await AdMob.trackingAuthorizationStatus();
      if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
    } catch (e) { console.warn('[Echoloop] ATT', e); }
  }
  adsReady = true;
  preloadAd();
}

async function preloadAd() {
  if (!adsReady || pass) return;
  try {
    await AdMob.prepareInterstitial({ adId: config.ads.interstitial[platform], isTesting: config.ads.testing });
  } catch (e) { console.warn('[Echoloop] ad load', e); }
}

export const monetization = {
  demo: !native,
  ready: native
    ? Promise.allSettled([initBilling(), initAds()]).then((r) => r.forEach((x) => x.status === 'rejected' && console.warn(x.reason)))
    : Promise.resolve(),

  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  hasPass() { return native ? pass : !!demoPass(); },

  // Text for the menu button, e.g. "Pass active" or "Trial: 2d left".
  label() {
    if (native) return pass ? 'Pass active' : 'Loop Pass';
    const d = demoPass();
    if (!d) return 'Loop Pass';
    return d.sub ? 'Pass active' : `Trial: ${Math.ceil((d.until - Date.now()) / 864e5)}d left`;
  },

  // Store prices, localised by Apple/Google. Falls back to list prices until offerings load.
  price(plan) {
    const p = pkgs[plan]?.product;
    if (p) return { price: p.priceString, per: plan === 'year' ? '/yr' : '/mo' };
    return plan === 'year' ? { price: '$29.99', per: '/yr' } : { price: '$4.99', per: '/mo' };
  },

  canBuy() { return !native || Object.keys(pkgs).length > 0; },

  // Returns true when the Pass is active afterwards. Cancelling returns false without an error.
  async purchase(plan) {
    if (!native) {
      try { localStorage.setItem(DEMO_KEY, JSON.stringify({ until: Date.now() + 3 * 864e5, plan })); } catch {}
      emit();
      return true;
    }
    const aPackage = pkgs[plan];
    if (!aPackage) throw new Error('This plan is not available yet. Check your connection and try again.');
    try {
      const { customerInfo } = await Purchases.purchasePackage({ aPackage });
      fromInfo(customerInfo);
      return pass;
    } catch (e) {
      if (e?.userCancelled || e?.code === '1' || e?.code === 1) return false;
      throw e;
    }
  },

  async restore() {
    if (!native) return !!demoPass();
    const { customerInfo } = await Purchases.restorePurchases();
    fromInfo(customerInfo);
    return pass;
  },

  resetDemo() {
    if (native) return;
    try { localStorage.removeItem(DEMO_KEY); } catch {}
    emit();
  },

  // Called after each game over. Shows an interstitial to free players on a gentle schedule.
  async afterRun(totalRuns) {
    if (!native || pass || !adsReady) return false;
    const a = config.ads;
    if (a.enabled === false) return false;
    if (totalRuns <= a.graceRuns || totalRuns % a.everyNRuns !== 0) return false;
    if (Date.now() - lastAdAt < a.minSecondsBetween * 1000) return false;
    let shown = false;
    try {
      await AdMob.showInterstitial();
      lastAdAt = Date.now(); shown = true;
    } catch (e) { console.warn('[Echoloop] ad show', e); }
    preloadAd();
    return shown;
  },
};
