ALTER TABLE "credit_reports"
ALTER COLUMN "report_date" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "recommendations"
ADD COLUMN "is_current" boolean DEFAULT true NOT NULL;