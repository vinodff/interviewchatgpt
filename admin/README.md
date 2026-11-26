# InterviewWin admin panel

A private dashboard for the website's Supabase data: users, sign-ups, minutes, sessions, payments and referrals, plus **Add minutes** for a user. It runs only on your computer and is never deployed.

## Start it

1. Double-click **`Start Admin Panel.cmd`** in the repo root.
2. The first time, it creates `admin/.env` and opens it in Notepad. Paste your Supabase key after `SUPABASE_SERVICE_ROLE_KEY=`, save, and run it again.
   Get the key from https://supabase.com/dashboard/project/vcpvpzxytleafevindjb/settings/api-keys (the `service_role` key, or a Secret key starting `sb_secret_`).
3. Your browser opens the panel. Keep the black window open while you use it; close it to stop.

Without the launcher: `cd admin` then `npm start` (Node 20 or newer, no packages to install).

## Why only you can see it

- It listens on `127.0.0.1`, so nothing on your network or the internet can connect.
- Each start creates a new secret sign-in link (shown in the window) that works once. After it, you stay signed in for 12 hours; restart the panel for a new link.
- It refuses requests that claim another hostname, and changes need a header other websites cannot send.
- The Supabase key stays in the local server. It is never sent to the browser, and `admin/.env` is git-ignored.

## Notes

- **Add minutes** raises the user's monthly allowance by exactly that many minutes. Every change is written to `data/admin-audit.jsonl` (git-ignored).
- Tests: `cd admin` then `npm test`.
