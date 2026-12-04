export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** Demo mode never runs on a Vercel production deployment. */
export const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === "1" && process.env.NEXT_PUBLIC_VERCEL_ENV !== "production";

export const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
