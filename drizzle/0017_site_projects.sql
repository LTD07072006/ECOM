CREATE TABLE "market_entry"."site_projects" (
	"project_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"sector" text NOT NULL,
	"criteria" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"owner_actor" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_projects_name_check" CHECK (char_length("name") BETWEEN 2 AND 160),
	CONSTRAINT "site_projects_sector_check" CHECK ("sector" in ('retail', 'manufacturing', 'logistics', 'enterprise'))
);
--> statement-breakpoint
CREATE TABLE "market_entry"."site_project_members" (
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"actor" text NOT NULL,
	"role" text NOT NULL,
	"invited_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_project_members_pk" PRIMARY KEY("project_id", "actor"),
	CONSTRAINT "site_project_members_role_check" CHECK ("role" in ('owner', 'editor', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "market_entry"."site_project_candidates" (
	"candidate_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"name" text NOT NULL,
	"address" text,
	"latitude" numeric(9, 6) NOT NULL,
	"longitude" numeric(9, 6) NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"parcel_id" uuid,
	"note" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_project_candidates_name_check" CHECK (char_length("name") BETWEEN 1 AND 200),
	CONSTRAINT "site_project_candidates_lat_check" CHECK ("latitude" BETWEEN 8 AND 24),
	CONSTRAINT "site_project_candidates_lng_check" CHECK ("longitude" BETWEEN 102 AND 110),
	CONSTRAINT "site_project_candidates_source_check" CHECK ("source" in ('manual', 'csv', 'parcel'))
);
--> statement-breakpoint
CREATE INDEX "site_project_candidates_project_idx" ON "market_entry"."site_project_candidates" ("project_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "site_project_candidates_parcel_uq" ON "market_entry"."site_project_candidates" ("project_id", "parcel_id") WHERE "parcel_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE "market_entry"."site_project_reference_points" (
	"point_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"latitude" numeric(9, 6) NOT NULL,
	"longitude" numeric(9, 6) NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_project_reference_points_kind_check" CHECK ("kind" in ('own_store', 'competitor', 'point_of_sale')),
	CONSTRAINT "site_project_reference_points_lat_check" CHECK ("latitude" BETWEEN 8 AND 24),
	CONSTRAINT "site_project_reference_points_lng_check" CHECK ("longitude" BETWEEN 102 AND 110)
);
--> statement-breakpoint
CREATE INDEX "site_project_reference_points_project_idx" ON "market_entry"."site_project_reference_points" ("project_id");
--> statement-breakpoint
CREATE TABLE "market_entry"."site_project_snapshots" (
	"snapshot_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"label" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_project_snapshots_label_check" CHECK (char_length("label") BETWEEN 1 AND 160)
);
--> statement-breakpoint
CREATE TABLE "market_entry"."site_project_surveys" (
	"survey_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"candidate_id" uuid REFERENCES "market_entry"."site_project_candidates"("candidate_id") ON DELETE set null,
	"scheduled_for" timestamp with time zone NOT NULL,
	"note" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_project_surveys_status_check" CHECK ("status" in ('planned', 'done', 'cancelled'))
);
