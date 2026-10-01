const {
  withAndroidManifest,
  withAndroidStyles,
} = require('expo/config-plugins');

/**
 * Naprawia dwie uwagi Google Play dla wersji 6:
 *
 * 1. Edge-to-edge — Android 15 wycofał `android:statusBarColor`
 *    i `windowOptOutEdgeToEdgeEnforcement`. Usuwamy oba, żeby aplikacja
 *    rysowała się pod paskiem systemowym bez wycofanych API.
 *
 * 2. Duże ekrany — `android:screenOrientation` blokował zmianę rozmiaru
 *    na składanych i tabletach. Ustawiamy `default` oraz jawnie
 *    `resizeableActivity="true"`, żeby Android 16 nie ignorował ograniczeń.
 */
const withEdgeToEdgeAndResizable = (config) => {
  config = withAndroidManifest(config, (cfg) => {
    const application = cfg.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:resizeableActivity'] = 'true';
    }

    for (const activity of cfg.modResults.manifest.application?.[0]?.activity ?? []) {
      if (activity.$?.['android:name']?.includes('MainActivity')) {
        activity.$['android:screenOrientation'] = 'fullUser';
      }
    }

    return cfg;
  });

  config = withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults.resources;

    for (const style of styles.style ?? []) {
      const items = style.item ?? [];
      style.item = items.filter(
        (item) => item.$?.['name'] !== 'android:statusBarColor'
      );

      // Wycofany w Androidzie 15 sposób na rezygnację z edge-to-edge.
      if (style.$?.['name'] === 'AppTheme') {
        style.item = style.item.filter(
          (item) =>
            item.$?.['name'] !== 'android:windowOptOutEdgeToEdgeEnforcement' &&
            item.$?.['name'] !== 'android:enforceStatusBarContrast'
        );
      }
    }

    return cfg;
  });

  return config;
};

module.exports = withEdgeToEdgeAndResizable;