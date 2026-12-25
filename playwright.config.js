import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.js",
  use: {
    baseURL: "http://127.0.0.1:5181",
    launchOptions: {
      args: ["--use-fake-device-for-media-stream"],
      executablePath: process.env.CHROMIUM_PATH || undefined,
    },
  },
  projects: [
    { name: "ponsel", use: { viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 850 } } },
  ],
  webServer: {
    command:
      "npm run dev -- --host 127.0.0.1 --port 5181 --strictPort --mode test --bypass-lock",
    env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    url: "http://127.0.0.1:5181",
  },
});
