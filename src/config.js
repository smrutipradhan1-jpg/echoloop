const env = import.meta.env;
export const config = {
  rcKeys: { ios: env.VITE_RC_IOS_KEY || '', android: env.VITE_RC_ANDROID_KEY || '' },
  // RevenueCat entitlement that unlocks Loop Pass, and package ids in the "default" offering.
  entitlement: 'pass',
  packages: { year: '$rc_annual', month: '$rc_monthly' },
  ads: {
    testing: env.VITE_ADS_TESTING !== 'false',
    interstitial: {
      ios: env.VITE_ADMOB_INTERSTITIAL_IOS || 'ca-app-pub-3940256099942544/4411468910',
      android: env.VITE_ADMOB_INTERSTITIAL_ANDROID || 'ca-app-pub-3940256099942544/1033173712',
    },
    everyNRuns: 3,       // show an interstitial after every 3rd game over for free players
    graceRuns: 2,        // never show ads in a player's first 2 runs
    minSecondsBetween: 90,
  },
  termsUrl: env.VITE_TERMS_URL || 'https://example.com/terms',
  privacyUrl: env.VITE_PRIVACY_URL || 'https://example.com/privacy',
};
