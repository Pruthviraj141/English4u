# Optional English4u AI coach

Deploy during the testing handoff. Install the pinned Worker dependencies with `npm ci` in this directory. Set the Worker secrets `GROQ_API_KEY` and `APP_ACCESS_TOKEN` with `npx wrangler secret put <name>`. Use a fresh Groq key and a privately shared random token of at least 24 characters. Choose the structured-output model via `GROQ_MODEL` in `wrangler.toml` and deploy with `npm run deploy`.

In English4u Settings, enter the HTTPS Worker origin and the shared token. Enable feedback or cloud transcription only if wanted. The Worker accepts the Android Capacitor origin by default. Set `ALLOWED_ORIGIN` to an additional trusted origin only if needed for browser verification.

The Worker only forwards authenticated requests to Groq. No database or audio storage is configured. Service quotas depend on the Groq organisation and Cloudflare plan.

For optional American English Orpheus narration, enable `ORPHEUS_ENABLED` only after checking the Groq organisation is on the intended free plan and the model is available. Then opt in under AI settings on the device. Bundled Kokoro audio plays without this setup.
