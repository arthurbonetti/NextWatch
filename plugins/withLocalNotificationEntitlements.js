const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = (config) => withEntitlementsPlist(config, (mod) => {
  // expo-notifications adds APNs by default. Local reminders only need device authorization.
  delete mod.modResults['aps-environment'];
  return mod;
});
