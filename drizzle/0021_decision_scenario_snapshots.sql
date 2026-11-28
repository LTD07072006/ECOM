CREATE TABLE IF NOT EXISTS "market_entry"."decision_scenario_snapshots" (
	"snapshot_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"formula_version" text NOT NULL,
	"dataset_release" text NOT NULL,
	"geography_release" text NOT NULL,
	"survey_release" text NOT NULL,
	"sector" text NOT NULL,
	"filters" jsonb NOT NULL,
	"weights" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "decision_scenario_snapshots_sector_check" CHECK ("market_entry"."decision_scenario_snapshots"."sector" in ('retail', 'manufacturing', 'logistics', 'enterprise'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "decision_scenario_snapshots_created_idx" ON "market_entry"."decision_scenario_snapshots" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "decision_scenario_snapshots_release_idx" ON "market_entry"."decision_scenario_snapshots" USING btree ("dataset_release", "geography_release", "survey_release");
