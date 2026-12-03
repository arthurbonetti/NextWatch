// O mesmo callback exato é usado pelo SDK e pelo filtro de links nativos.
module.exports = ({ config }) => {
  const callback = process.env.EXPO_PUBLIC_RECOVERY_URL;
  if (!callback) return config;
  const url = new URL(callback);
  if (url.protocol !== 'https:' || callback !== `${url.origin}/reset-password` || url.port) {
    throw new Error('EXPO_PUBLIC_RECOVERY_URL deve ser https://<domínio>/reset-password.');
  }
  return {
    ...config,
    ios: { ...config.ios, associatedDomains: [`applinks:${url.hostname}`] },
    android: {
      ...config.android,
      intentFilters: [{
        action: 'VIEW',
        autoVerify: true,
        category: ['BROWSABLE', 'DEFAULT'],
        data: [{ scheme: 'https', host: url.hostname, path: url.pathname }],
      }],
    },
  };
};
