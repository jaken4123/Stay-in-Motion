# STAY IN MOTION

**FOUR RUNNERS. ONE MISSION.** A private running club app for Jake, Chaz, Stephen and Jordan.

Next.js + TypeScript + Tailwind, Supabase (Postgres, Auth, Realtime), hosted on Vercel. Targets the free tiers of both: Vercel Hobby and Supabase Free.

---

## What's in Version One

- **Google sign-in, four people only.** Access is enforced in the database with row-level security (RLS). A forwarded link or an unknown Google account sees nothing.
- **Log Run** with miles, duration and date (defaults to today in Central time) plus optional notes. Past dates, edits and deletes are allowed. Validation is mirrored in the database. A double tap or a retry can't create a duplicate run, and a clear success toast confirms each save.
- **Team scoreboard** for the weekly 50 mi challenge, which Jake can edit. It shows true %, miles to go, and an honest change vs. the *same point* last week.
- **Weekly head-to-head battles.** Three-week rotation. Scoring is goal-completion % capped at 100, using a goal locked at Monday 00:00 Central. Statuses are Not started, In progress, Tied, Finished and No result. Past weeks stay browsable.
- **Market-style mileage chart.** Day, Week and Month views, any mix of runners, a touch crosshair, an optional dotted comparison, and selectable past months.
- **Runner cards** with rank, weekly miles, goal % and a 7-day sparkline, plus a personal run history with a 12-week chart.
- **Post-run badges.** You can send one *Stay in Motion* (or *Attack Your Day* / *Go Get ’Em*) and one *Get Shit On 💩* per saved run. The database enforces the limit. There's an inbox, received counters on every profile, and a mute option.
- **Return reasons** you can trust: a "Since your last visit" line (only when something real happened), a Sunday recap tile, and a celebration for genuine milestones.
- **Live updates across phones** (Supabase Realtime, plus a refresh whenever the app comes back to the foreground). A "Live" dot appears only while the realtime connection is actually up.
- **Installable** from iPhone Safari via Add to Home Screen, with a web manifest, icons, safe areas and standalone mode.
- **Demo mode** with placeholder runners and the four preview states. It's disabled on production deployments.

The phased backlog is in [`docs/BACKLOG.md`](docs/BACKLOG.md).

## Project layout

```
supabase/migrations/   schema, RLS, functions (run in order)
supabase/tests/        RLS + integrity test suite (56 checks) for plain Postgres
src/lib/               dates (America/Chicago), stats, battles, view models (+ tests)
src/lib/backend/       Supabase backend + in-memory demo backend
src/components/        UI
src/app/               routes: / · /login · /auth/callback · /not-approved · /preview (demo only)
```

## Run locally

```bash
npm install
cp .env.example .env.local        # fill in Supabase URL + anon key
npm run dev                       # http://localhost:3000
npm run dev:demo                  # placeholder data, no Supabase needed; /preview?state=empty|midweek|goal|complete
npm test                          # date / scoring / preview-state tests
npm run test:db                   # migrations + RLS tests (needs local Postgres: PGHOST/PGPORT/PGUSER)
npm run typecheck
```

---

# Setup: what Jake needs to do

These steps need your accounts. None of them costs money. Replace `YOUR-APP` with your Vercel project name and `YOUR-REF` with your Supabase project ref.

### 1. GitHub: private repo

1. Create a **private** repo named `stay-in-motion` at github.com/new. Don't add a README.
2. From this folder:
   ```bash
   git remote add origin git@github.com:<you>/stay-in-motion.git
   git push -u origin main
   ```
   *(Or connect GitHub to Claude, under claude.ai → Settings → Connectors, and Claude can push it for you.)*

### 2. Supabase: database and auth

1. Create a project at supabase.com (Free plan, region **US East** or **US Central**). Save the database password in your password manager.
2. Open **SQL Editor** and run each file in `supabase/migrations/` **in order** (`…0001_init.sql`, then `…0002_rls.sql`).
   *(Or use the CLI: `supabase link --project-ref YOUR-REF && supabase db push`.)*
3. Confirm Realtime is on: **Database → Publications → supabase_realtime** should list `runs`, `badges`, `personal_goals`, `team_goals` and `club_settings`.
4. **Authentication → Sign In / Providers**:
   - **Email**: turn it **off**. Google is the only way in, and no email or SMTP setup is needed.
   - **Google**: turn it on and paste the Client ID and Secret from step 3 below.
5. **Authentication → URL Configuration**:
   - Site URL: `https://YOUR-APP.vercel.app`
   - Redirect URLs: `https://YOUR-APP.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`
6. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key for Vercel. **Never** copy the `service_role` / secret key anywhere. The app doesn't use it.

### 3. Google: OAuth client

1. Go to console.cloud.google.com, create a project, and open **APIs & Services → OAuth consent screen**.
   - User type: **External**. App name: Stay in Motion. Scopes: only `openid`, `email` and `profile`.
   - Leave it in **Testing** and add the four Google emails as **Test users**. This is a second lock: Google itself refuses anyone else.
2. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origins: `https://YOUR-APP.vercel.app` and `http://localhost:3000`
   - Authorized redirect URI: `https://YOUR-REF.supabase.co/auth/v1/callback`
3. Paste the Client ID and Secret into Supabase (step 2.4).

### 4. Enter the four authorized emails (private, never in the repo)

In **Supabase → SQL Editor**, run this once with the real addresses filled in:

```sql
insert into private.member_emails (member_id, email)
select m.id, lower(v.email) from public.members m
join (values
  ('jake',    'REPLACE@gmail.com'),
  ('chaz',    'REPLACE@gmail.com'),
  ('stephen', 'REPLACE@gmail.com'),
  ('jordan',  'REPLACE@gmail.com')
) as v(slug, email) on v.slug = m.slug
on conflict (member_id) do update set email = excluded.email;
```

The emails live in the `private` schema, which isn't exposed through the API. Inside the app, even Jake only sees masked forms (`j•••@gmail.com`). Later changes can be made from **Me → Club admin**.

**Optional extra lock:** **Authentication → Hooks → Before User Created → Postgres → `public.hook_before_user_created`**. With this on, Supabase refuses to create a user for any other Google account at all.

### 5. Vercel: hosting

1. At vercel.com/new, import the GitHub repo (framework: Next.js; defaults are fine).
2. **Environment Variables** (Production and Preview):
   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL from step 2.6 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key from step 2.6 |

   Don't set `NEXT_PUBLIC_DEMO_MODE` on Vercel. It's ignored in production anyway.
3. Deploy. If the URL Vercel assigns differs from what you entered in steps 2.5 and 3.2, update both places.
4. Leave Vercel's **Deployment Protection** at its default. Production URLs are public, and sign-in plus RLS protect the data.

### 6. Season start and goals

- Week 01 is set to start **Monday, Dec 7, 2026** (Jake vs. Chaz, Stephen vs. Jordan). You can change this under **Me → Club admin**.
- Each runner should set a **weekly goal before Monday 00:00 Central**. Goals lock when the week starts, so a goal set mid-week applies from the next Monday. Battles without a locked goal show *Goal not set / No result*.

### 7. Install on iPhone

Open the URL in **Safari**, tap **Share → Add to Home Screen → Add**, then open the app from the home screen and sign in with Google.

---

## Verification checklist before calling it live

| Check | How |
|---|---|
| Two phones see the same totals | Jake logs a 1.00 mi test run, and Chaz's phone updates without signing in again. Delete the test run afterwards. |
| Nobody edits another person's run | Only your own runs appear under *My runs*. The database refuses anything else (covered in `supabase/tests/rls_test.sql`). |
| Unapproved account sees nothing | Sign in with a fifth Google account. Google Testing mode blocks it, and with that off, the app shows *not on the roster* and no data. |
| Forwarded link | Open the URL in a private window: you get the login screen and nothing else. |
| Sunday/Monday and month boundaries | Covered by unit tests. On a real device, log a run dated Sunday and one dated Monday and confirm they land in different weeks. |
| Installability | Check on a real iPhone: Add to Home Screen opens full-screen with the icon, and the Google sign-in round-trip works inside the installed app. |

## Security model

- Every table has RLS enabled. The `anon` role has no access at all. Signed-in users get rows only if their auth user is linked to an **active** member.
- Linking happens in `claim_membership()`. It matches the verified Google email against `private.member_emails`.
- Runs, goals and badges: members read everything in the club, but insert, edit and delete **only their own**. The admin can manage membership, the team goal and settings, but **cannot** change anyone's runs or re-point a login.
- Badges: one of each kind per run (unique key), sender must own the run, no self-sends, recipient must be an active member, and wording is restricted to the approved phrases.
- There are no secrets in the browser or repo. The anon key is meant to be public, and the service-role key is never used.

## Notes

- Strava isn't connected and never feeds mileage. Jake can add a link to the club's Strava page under **Club admin**.
- No push, email or SMS notifications in V1, so there's no notification settings screen.
- Deleting a run also removes the badges sent for that run.
