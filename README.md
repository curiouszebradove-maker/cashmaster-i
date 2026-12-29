# Cashmaster Lite (PWA)

An offline-first Progressive Web App port of the Cashmaster Shiny app, ready to host on GitHub Pages and install on your phone.

## Features
- **All 5 Tabs**: Main (Expense), Add money, Profiles, Data, and Themes
- **Pending Export Counter**: Badge in the top header and status bar in the Data tab show how many transactions haven't been exported to CSV yet (resets to `0` when you export).
- **RStudio-ready CSV Import/Export**: Same columns as your Shiny app (`id,occurred_at_utc,profile,type,amount,reason,store,location,notes`). Merge-by-ID on import.
- **Sticky Locations & Per-Location Stores**: Archive/unarchive locations without losing stores.
- **Custom Hex Themes & Profile PNG**: Saved per profile in `localStorage`.
- **100% Offline**: No external CDNs; balance chart is drawn with HTML5 `<canvas>` and assets are cached via `sw.js`.

## How to Host on GitHub Pages & Install on Your Phone
1. Create a new GitHub repository (e.g. `cashmaster-lite`).
2. Upload all files inside this folder (`index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`, `README.md`) to the root of the repo.
3. Go to **Settings -> Pages -> Build and deployment**, set Source to **Deploy from a branch**, pick `main` / `/ (root)`, and click **Save**.
4. Open the published URL on your phone:
   - **iOS (Safari)**: Tap **Share -> Add to Home Screen**.
   - **Android (Chrome)**: Tap **Menu (⋮) -> Add to Home screen / Install app**.
