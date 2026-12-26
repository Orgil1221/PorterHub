// app.json holds the settings. APP_VARIANT=development builds a separate "TeeverHub Dev" app that loads the
// screens live from a computer, and can sit on a phone next to the real one.
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'development') return config;
  return {
    ...config,
    name: 'TeeverHub Dev',
    android: { ...config.android, package: 'mn.teeverhub.driver.dev' },
    plugins: [
      ...config.plugins,
      ['expo-dev-client', { embeddedBundle: true, skipOnboarding: true, showMenuAtLaunch: false, toolsButton: false }],
    ],
  };
};
