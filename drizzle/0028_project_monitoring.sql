CREATE TABLE "market_entry"."project_saved_searches" (
	"search_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"label" text NOT NULL,
	"criteria" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_evaluated_at" timestamp with time zone,
	CONSTRAINT "project_saved_searches_label_check" CHECK (char_length("label") BETWEEN 1 AND 120),
	CONSTRAINT "project_saved_searches_criteria_check" CHECK (jsonb_typeof("criteria") = 'object')
);
--> statement-breakpoint
CREATE TABLE "market_entry"."project_notifications" (
	"notification_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"ref_id" text,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "project_notifications_kind_check" CHECK ("kind" in ('new_matching_parcel', 'lease_status_changed', 'data_release')),
	CONSTRAINT "project_notifications_project_dedupe_key" UNIQUE ("project_id", "dedupe_key")
);
--> statement-breakpoint
CREATE INDEX "project_notifications_project_created_idx" ON "market_entry"."project_notifications" ("project_id", "created_at" DESC);
