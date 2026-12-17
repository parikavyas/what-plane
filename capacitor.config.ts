import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.whatplane",
  appName: "What Plane",
  webDir: "dist",
  backgroundColor: "#e3f3fc",
  plugins: {
    // Send fetch() through the phone's own networking, so the Vercel api/ functions
    // need no CORS headers for the app.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
