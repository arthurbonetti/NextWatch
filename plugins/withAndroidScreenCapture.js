const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

module.exports = (config) => withAndroidStyles(config, (mod) => {
  // Permite gravar telas com campos de senha no Android 15 ou posterior.
  mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
    add: true,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    name: 'android:contentSensitivity',
    value: 'notSensitive',
  });
  return mod;
});
