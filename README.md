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

The starter catalog is intentionally small; it is not presented as a complete or verified franchise database. Episode appearance links, release dates, rarity, and valuations should be added only when supported by reliable sources. The app supports source URLs and verification notes for that reason.

## Local development

Serve the repository over HTTPS or a local development server. Supabase Auth requires a valid redirect URL. Add the deployed app URL to the Supabase project's **Authentication → URL Configuration → Redirect URLs** allowlist. The app requests the current page URL as the email verification redirect.

## Disclaimer

Unofficial fan-made collector tool. Beyblade names, characters, images, and related trademarks belong to their respective rights holders. This project is not affiliated with or endorsed by Takara Tomy, Hasbro, or other rights holders.
