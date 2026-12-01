# Formwise — Supabase edition

A responsive HTML/CSS/JavaScript exam website with teacher/student views, Google sign-in through Supabase Auth, cloud storage for exams and submissions, two-warning auto-submit, automatic scoring, and teacher analytics.

## 1. Create and configure Supabase

1. Create a project at https://supabase.com/dashboard.
2. Open **Project Settings → API** and copy the **Project URL** and **publishable key** (or legacy `anon` public key).
3. Put those values in `js/supabase-config.js`.
4. Change `SUPABASE_ENABLED` to `true`.
5. In Supabase **SQL Editor**, run the complete `supabase/schema.sql` file.
6. In Supabase **Authentication → Providers → Google**, enable Google and enter the Google OAuth Client ID and Client Secret from Google Cloud Console.
7. In Supabase **Authentication → URL Configuration**, set your deployed site URL as the Site URL and add your local development URL (for example `http://localhost:8000`) plus the deployed URL to Redirect URLs.
8. Serve the folder through a web server. For local testing:

   ```bash
   python -m http.server 8000
   ```

   Open http://localhost:8000.

## 2. Google OAuth setup

In Google Cloud Console, configure an OAuth 2.0 Web Client. Add the Supabase callback URL shown in the Google provider setup page as an authorized redirect URI. Add your actual site domain to authorized JavaScript origins if Google requests it. Use the Client ID and Secret only in the Supabase provider settings, not in this website's JavaScript.

## 3. What is stored

- `exams`: quiz title, instructions, duration, passing score, question JSON, owner, and creation time.
- `submissions`: student identity, answers, score summary, warning count, submission reason, and timestamp.

The SQL creates Row Level Security policies so authenticated users can read published exams, teachers can create/delete their own exams, students can read their own submissions, and exam owners can read submissions for their exams.

## Important production security notes

- **Do not put the Supabase `service_role` secret in browser code.** The browser should use only the publishable/anon key.
- The current starter still sends each question's correct-answer index to the browser and calculates the score client-side. This means a determined student can inspect the answer key or alter a score. Before using this for real/high-stakes exams, move answer keys into a private table and perform grading in a trusted Supabase Edge Function or other server-side service. Do not treat the current client-side score as tamper-proof.
- The role switch is currently a UI convenience, not an assigned/verified role. Database ownership policies protect records, but production teacher permissions should be based on an admin-managed role table or custom claims—not a user-controlled role selector.
- Browser focus and clipboard monitoring is a deterrent, not secure proctoring. A browser cannot reliably submit after it has fully closed.
- Add a privacy notice, retention policy, and data deletion workflow before collecting student information.

## Demo mode

Until Supabase is configured and `SUPABASE_ENABLED` is true, the app runs with local browser storage and sample data. Demo login is simulated and is not real authentication.
