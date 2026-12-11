# Beyblade Collector's Hub

A mobile-first collector companion for Beyblades across the Plastic Generation, Metal Fight, Burst, and Beyblade X eras.

## Current build

The app supports a private Supabase account and cloud sync across devices. Sign in with a dedicated email/password account to access one private collection. Each account can access only its own records.

Features include collection records, catalog, wishlist, character and episode reference records, Beyblade-to-episode appearance links, timelines, battles, parts and combos, and JSON backup/restore.

## Account setup

1. Open the app over HTTPS.
2. Choose **Create a new account** and register with the collector's email address.
3. Verify the email if Supabase requests it, then sign in.
4. Use the same account on other devices to sync the collection.

The app uses the Supabase publishable key in the browser. This key is intended for client use; access is protected by Postgres Row Level Security. Never place a Supabase secret/service-role key in this repository.

## Data and privacy

Beyblade records are stored in `public.bb_user_data`, one private JSON document per authenticated user. Row Level Security restricts SELECT, INSERT, UPDATE, and DELETE to the signed-in user's own row. This table is separate from the Home-Supply inventory tables. The existing Home-Supply tables and policies are not used or modified by this app.

The reference catalog currently contains 741 Beyblade entries, 885 episode records, 499 characters, 21 sourced Beyblade-to-episode appearance links, 58 battles, 663 parts, 645 combinations, and 817 product/release records. These are reference counts, not collection quantities. Each reference record includes a source URL; the catalog summary also reports duplicate IDs and missing source links. Coverage is limited to records supported by the listed sources, and regional variants, episode links, release schedules, rarity, and valuations should not be treated as exhaustive. The official Takara Tomy BEYBLADE X lineup and TVmaze episode guide are tracked as source references.

## Automatic release refresh

GitHub Actions checks Takara Tomy's official English BEYBLADE X lineup every Monday at 13:17 UTC. It adds or updates dated Japan releases, keeps the official product names, and marks scheduled entries released after their announced date. A refresh that changes the catalog is committed and published to GitHub Pages automatically. The catalog is fetched from the network on app startup when online, with the cached copy retained for offline use. It also imports dated items from Beyblade.com’s official global news page. The News & Updates page includes curated announcements and links to Takara Tomy, Hasbro, and TV Tokyo sources.

This automation covers official Takara Tomy BEYBLADE X announcements. It does not infer Hasbro or other regional dates, and it does not write to Supabase or private collections. You can also run **Deploy to GitHub Pages** manually from the repository's Actions page to refresh immediately.

## Deployment

The repository includes a GitHub Actions workflow that publishes the static app to GitHub Pages from `main`. The app reads `catalog.json` as a same-origin static file and keeps authentication and private collection data in the existing Supabase project. After enabling GitHub Pages with **GitHub Actions** as its build source, add the deployed Pages URL to the Supabase Authentication redirect URL allowlist so email verification redirects return to the app.

## Local development

Serve the repository over HTTPS or a local development server. Supabase Auth requires a valid redirect URL. Add the deployed app URL to the Supabase project's **Authentication → URL Configuration → Redirect URLs** allowlist. The app requests the current page URL as the email verification redirect.

## Disclaimer

Unofficial fan-made collector tool. Beyblade names, characters, images, and related trademarks belong to their respective rights holders. This project is not affiliated with or endorsed by Takara Tomy, Hasbro, or other rights holders.
