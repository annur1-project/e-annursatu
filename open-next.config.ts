import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({
  // Konfigurasi default OpenNext Cloudflare tanpa ketergantungan R2 bucket wajib.
  // Aktifkan r2IncrementalCache jika sudah menyediakan R2 bucket di wrangler.jsonc.
});
