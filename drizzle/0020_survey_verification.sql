ALTER TABLE "market_entry"."survey_aggregates" ALTER COLUMN "quality_status" SET DEFAULT 'supported';--> statement-breakpoint
ALTER TABLE "market_entry"."survey_studies" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "market_entry"."survey_studies" ADD COLUMN "verified_by" text;--> statement-breakpoint
ALTER TABLE "market_entry"."survey_studies" ADD COLUMN "verification_reference" text;--> statement-breakpoint
ALTER TABLE "market_entry"."survey_studies" ADD CONSTRAINT "survey_studies_verification_check" CHECK (("market_entry"."survey_studies"."verified_at" is null and "market_entry"."survey_studies"."verified_by" is null and "market_entry"."survey_studies"."verification_reference" is null)
				or ("market_entry"."survey_studies"."verified_at" is not null and "market_entry"."survey_studies"."verified_by" is not null
					and "market_entry"."survey_studies"."verification_reference" is not null and not "market_entry"."survey_studies"."is_demo" and "market_entry"."survey_studies"."source_url" is not null));--> statement-breakpoint
-- Earlier imports used the same quality label for every aggregate.
UPDATE "market_entry"."survey_aggregates" SET "quality_status" = 'supported'
WHERE "quality_status" = 'verified';
