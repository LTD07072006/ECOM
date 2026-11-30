ALTER TABLE "market_entry"."entry_requirements"
	DROP CONSTRAINT IF EXISTS "entry_requirements_sector_check",
	ADD CONSTRAINT "entry_requirements_sector_check" CHECK ("sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain'));
--> statement-breakpoint
ALTER TABLE "market_entry"."survey_studies"
	DROP CONSTRAINT IF EXISTS "survey_studies_sector_check",
	ADD CONSTRAINT "survey_studies_sector_check" CHECK ("sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain'));
--> statement-breakpoint
ALTER TABLE "market_entry"."investment_contacts"
	DROP CONSTRAINT IF EXISTS "investment_contacts_sector_check",
	ADD CONSTRAINT "investment_contacts_sector_check" CHECK ("sector" is null or "sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain'));
--> statement-breakpoint
ALTER TABLE "market_entry"."investment_incentives"
	DROP CONSTRAINT IF EXISTS "investment_incentives_sector_check",
	ADD CONSTRAINT "investment_incentives_sector_check" CHECK ("sector" is null or "sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain'));
--> statement-breakpoint
ALTER TABLE "market_entry"."investment_opportunities"
	DROP CONSTRAINT IF EXISTS "investment_opportunities_sector_check",
	ADD CONSTRAINT "investment_opportunities_sector_check" CHECK ("sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain'));
--> statement-breakpoint
ALTER TABLE "market_entry"."site_projects"
	DROP CONSTRAINT IF EXISTS "site_projects_sector_check",
	ADD CONSTRAINT "site_projects_sector_check" CHECK ("sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain'));
--> statement-breakpoint
CREATE TABLE "market_entry"."partner_api_clients" (
	"client_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid REFERENCES "market_entry"."portal_organizations"("org_id") ON DELETE set null,
	"name" text NOT NULL,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"allowed_origins" text[] DEFAULT '{}'::text[] NOT NULL,
	"rate_limit_per_min" integer DEFAULT 120 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "partner_api_clients_key_hash_uq" UNIQUE ("key_hash"),
	CONSTRAINT "partner_api_clients_name_check" CHECK (char_length("name") BETWEEN 2 AND 160),
	CONSTRAINT "partner_api_clients_key_prefix_check" CHECK (char_length("key_prefix") BETWEEN 8 AND 24),
	CONSTRAINT "partner_api_clients_key_hash_check" CHECK ("key_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "partner_api_clients_scopes_check" CHECK (cardinality("scopes") >= 1 AND "scopes" <@ ARRAY['map:read', 'geographies:read', 'parcels:read', 'flood:read', 'widget:embed']::text[]),
	CONSTRAINT "partner_api_clients_rate_check" CHECK ("rate_limit_per_min" BETWEEN 10 AND 2000),
	CONSTRAINT "partner_api_clients_status_check" CHECK ("status" in ('active', 'revoked'))
);
--> statement-breakpoint
CREATE INDEX "partner_api_clients_status_idx" ON "market_entry"."partner_api_clients" ("status", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE "market_entry"."partner_api_quotas" (
	"client_id" uuid NOT NULL REFERENCES "market_entry"."partner_api_clients"("client_id") ON DELETE cascade,
	"window_start" timestamp with time zone NOT NULL,
	"requests" integer NOT NULL,
	CONSTRAINT "partner_api_quotas_pk" PRIMARY KEY ("client_id", "window_start"),
	CONSTRAINT "partner_api_quotas_requests_check" CHECK ("requests" >= 0)
);
--> statement-breakpoint
CREATE INDEX "partner_api_quotas_window_idx" ON "market_entry"."partner_api_quotas" ("window_start");
--> statement-breakpoint
CREATE TABLE "market_entry"."revoked_operator_sessions" (
	"jti" uuid PRIMARY KEY NOT NULL,
	"actor" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "revoked_operator_sessions_exp_idx" ON "market_entry"."revoked_operator_sessions" ("expires_at");
--> statement-breakpoint
REVOKE ALL ON TABLE "market_entry"."inquiry_snapshot_privacy_key" FROM PUBLIC;
--> statement-breakpoint
UPDATE "market_entry"."investor_inquiries"
SET "retention_at" = ("created_at" AT TIME ZONE 'UTC' + interval '2 years') AT TIME ZONE 'UTC'
WHERE "retention_at" > ("created_at" AT TIME ZONE 'UTC' + interval '2 years') AT TIME ZONE 'UTC';
--> statement-breakpoint
ALTER TABLE "market_entry"."investor_inquiries"
	DROP CONSTRAINT IF EXISTS "investor_inquiries_retention_cap_check",
	ADD CONSTRAINT "investor_inquiries_retention_cap_check" CHECK ("retention_at" <= (("created_at" AT TIME ZONE 'UTC' + interval '2 years') AT TIME ZONE 'UTC'));
