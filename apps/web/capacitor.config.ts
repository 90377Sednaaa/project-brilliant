const config = {
  appId: 'org.projectbrilliant.app',
  appName: 'Project Brilliant',
  webDir: 'out',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
    SplashScreen: {
      backgroundColor: '#1b1a18',
      showSpinner: false,
    },
  },
};

export default config;
