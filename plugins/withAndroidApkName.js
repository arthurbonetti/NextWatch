const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = (config) => withAppBuildGradle(config, (mod) => {
  const marker = '// NextWatch APK name';
  if (!mod.modResults.contents.includes(marker)) {
    mod.modResults.contents += `\n${marker}\nandroid.applicationVariants.all { variant ->\n    if (variant.buildType.name == "release") {\n        variant.outputs.all { outputFileName = "NextWatch.apk" }\n    }\n}\n`;
  }
  return mod;
});
