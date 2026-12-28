const config = {
  appId: 'org.projectbrilliant.app',
  appName: 'Project Brilliant',
  webDir: 'out',
  backgroundColor: '#22211f',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    App: {
      // Keep the App plugin's back button handler active so Android back gestures
      // reach the web app instead of finishing the Activity.
      disableBackButtonHandler: false,
    },
    SystemBars: {
      // The app is dark-only; keep light system icons even when the device is in light mode.
      style: 'DARK',
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
