CREATE TABLE "financial_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"monthly_net_income" bigint,
	"monthly_essential_expenses" bigint,
	"monthly_loan_emis" bigint,
	"monthly_credit_card_minimums" bigint,
	"monthly_other_mandatory_payments" bigint,
	"emergency_savings" bigint,
	"monthly_safety_reserve" bigint,
	"income_type" text,
	"income_stability" text,
	"currency" text DEFAULT 'INR' NOT NULL,
	"last_reviewed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "financial_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "financial_profiles" ADD CONSTRAINT "financial_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "financial_profiles_user_idx" ON "financial_profiles" USING btree ("user_id");
--> statement-breakpoint
ALTER TABLE "public"."financial_profiles" ENABLE ROW LEVEL SECURITY;