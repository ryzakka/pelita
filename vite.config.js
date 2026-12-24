import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const pages = mode === "pages" || mode === "demo";
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } =
    loadEnv(mode, process.cwd());
  if (mode === "demo" && (url || key))
    throw Error("Gunakan build:pages untuk Supabase.");
  if (mode === "pages" || url || key) {
    if (
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url || "") ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key || "")
    ) {
      throw Error(
        "Periksa VITE_SUPABASE_URL dan publishable key (sb_publishable_…) di .env.local.",
      );
    }
  }
  return { base: pages ? "/pelita/" : "/" };
});
