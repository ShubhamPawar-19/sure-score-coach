-- Supabase security hardening: enable Row Level Security (RLS) on all public tables
-- with no anon/authenticated policies. Sure Score Coach accesses PostgreSQL strictly
-- server-side through Express + Drizzle ORM (never via browser-side Supabase clients).
-- Enabling RLS blocks accidental exposure through Supabase's auto-generated Data API.

ALTER TABLE "public"."assessment_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."consent_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."credit_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."credit_enquiries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."credit_findings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."credit_progress_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."credit_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."disputes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."recommendations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."user_actions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."user_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;