CREATE TABLE "market_entry"."investment_project_access" (
	"access_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"label" text NOT NULL,
	"role" text NOT NULL,
	"browser_hash" text,
	"invite_hash" text,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_project_access_invite_hash_unique" UNIQUE("invite_hash"),
	CONSTRAINT "investment_project_access_role_check" CHECK ("market_entry"."investment_project_access"."role" in ('owner', 'editor', 'viewer')),
	CONSTRAINT "investment_project_access_label_check" CHECK (char_length("market_entry"."investment_project_access"."label") between 1 and 80),
	CONSTRAINT "investment_project_access_credential_check" CHECK (
			("market_entry"."investment_project_access"."browser_hash" is not null and "market_entry"."investment_project_access"."invite_hash" is null and "market_entry"."investment_project_access"."expires_at" is null)
			or ("market_entry"."investment_project_access"."browser_hash" is null and "market_entry"."investment_project_access"."invite_hash" is not null and "market_entry"."investment_project_access"."expires_at" is not null and "market_entry"."investment_project_access"."role" <> 'owner')
		)
);
--> statement-breakpoint
CREATE TABLE "market_entry"."investment_projects" (
	"project_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"sector" text NOT NULL,
	"criteria" text DEFAULT '' NOT NULL,
	"shortlist_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"snapshot_id" uuid,
	"visit_date" date,
	"visit_route" jsonb,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investment_projects_sector_check" CHECK ("market_entry"."investment_projects"."sector" in ('retail', 'manufacturing', 'logistics', 'enterprise')),
	CONSTRAINT "investment_projects_name_check" CHECK (char_length("market_entry"."investment_projects"."name") between 1 and 120),
	CONSTRAINT "investment_projects_criteria_check" CHECK (char_length("market_entry"."investment_projects"."criteria") <= 2000),
	CONSTRAINT "investment_projects_shortlist_check" CHECK (jsonb_typeof("market_entry"."investment_projects"."shortlist_ids") = 'array' and jsonb_array_length("market_entry"."investment_projects"."shortlist_ids") <= 20)
);
--> statement-breakpoint
ALTER TABLE "market_entry"."investment_project_access" ADD CONSTRAINT "investment_project_access_project_fk" FOREIGN KEY ("project_id") REFERENCES "market_entry"."investment_projects"("project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_entry"."investment_projects" ADD CONSTRAINT "investment_projects_snapshot_fk" FOREIGN KEY ("snapshot_id") REFERENCES "market_entry"."decision_scenario_snapshots"("snapshot_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "investment_project_access_project_idx" ON "market_entry"."investment_project_access" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_access_owner_idx" ON "market_entry"."investment_project_access" USING btree ("project_id") WHERE "market_entry"."investment_project_access"."role" = 'owner';--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_access_browser_idx" ON "market_entry"."investment_project_access" USING btree ("browser_hash","project_id") WHERE "market_entry"."investment_project_access"."browser_hash" is not null and "market_entry"."investment_project_access"."revoked_at" is null;