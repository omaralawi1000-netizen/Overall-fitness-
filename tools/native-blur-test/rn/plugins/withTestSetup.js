// Prebuild plugin for the blur test: build for the phone's chip only (arm64) and ask for the
// screen's fastest refresh rate at its current resolution, exactly like the Compose app does.
const { withGradleProperties, withMainActivity } = require('expo/config-plugins');

module.exports = function withTestSetup(config) {
  config = withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.key !== 'reactNativeArchitectures');
    c.modResults.push({ type: 'property', key: 'reactNativeArchitectures', value: 'arm64-v8a' });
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
