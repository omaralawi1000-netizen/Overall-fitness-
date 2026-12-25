// Prebuild plugin: build for the phone's chip only (arm64), open on the home's own night blue instead of white, and ask for the
// screen's fastest refresh rate at its current resolution (120 Hz on the S26 Ultra). From the 2-3 Dec blur test (tools/native-blur-test/rn/).
const { withAndroidStyles, withGradleProperties, withMainActivity } = require('expo/config-plugins');

module.exports = function withPhoneSetup(config) {
  config = withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.key !== 'reactNativeArchitectures');
    c.modResults.push({ type: 'property', key: 'reactNativeArchitectures', value: 'arm64-v8a' });
    return c;
  });
  // Android shows a window of its own while the app starts, white unless told otherwise (0.5 to 0.7 s on the OnePlus, 23 Dec).
  // `activityBackground` is app.json's backgroundColor, the colour the home stands on until its place is drawn (home/Home.tsx).
  config = withAndroidStyles(config, (c) => {
    const start = c.modResults.resources.style.find((x) => x.$.name === 'Theme.App.SplashScreen');
    start.item = [
      { $: { name: 'android:windowBackground' }, _: '@color/activityBackground' },
      { $: { name: 'android:windowSplashScreenBackground', 'tools:targetApi': '31' }, _: '@color/activityBackground' },
    ];
    // Three buttons at the bottom instead of the swipe: Android lays a white strip under them unless told not to, and they are dark.
    c.modResults.resources.style.find((x) => x.$.name === 'AppTheme').item.push(
      { $: { name: 'android:enforceNavigationBarContrast', 'tools:targetApi': '29' }, _: 'false' },
      { $: { name: 'android:windowLightNavigationBar', 'tools:targetApi': '27' }, _: 'false' },
    );
    c.modResults.resources.$ = { ...c.modResults.resources.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
    return c;
  });
  return withMainActivity(config, (c) => {
    let src = c.modResults.contents;
    if (!src.includes('preferredDisplayModeId')) {
      src = src.replace(
        'super.onCreate(null)',
        `super.onCreate(null)
    val cur = display?.mode
    val best = display?.supportedModes
      ?.filter { it.physicalWidth == cur?.physicalWidth && it.physicalHeight == cur?.physicalHeight }
      ?.maxByOrNull { it.refreshRate }
    if (best != null) {
      window.attributes = window.attributes.also { it.preferredDisplayModeId = best.modeId }
    }`
      );
    }
    c.modResults.contents = src;
    return c;
  });
};
