// Supabase project settings: Project Settings → API.
// Use the Project URL and the publishable/anon public key only.
// NEVER put the service_role key in browser code.
export const supabaseConfig = {
  url: "https://jafgmaxzruvzuxjahygd.supabase.co",
  anonKey:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImphZmdtYXh6cnV2enV4amFoeWdkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwOTA1MzksImV4cCI6MjExMTY2NjUzOX0.kHoq1a5XBd-4BcOi5j10NqSn4-Wc78OQXgD89ADk8QA",
};

// Set true after replacing both placeholders and running supabase/schema.sql.
export const SUPABASE_ENABLED = Boolean(
  supabaseConfig.url && supabaseConfig.anonKey,
);
