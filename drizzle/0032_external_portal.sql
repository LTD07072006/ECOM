CREATE TABLE "market_entry"."portal_organizations" (
	"org_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"email_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"province_code" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_organizations_name_check" CHECK (char_length("name") BETWEEN 2 AND 200),
	CONSTRAINT "portal_organizations_kind_check" CHECK ("kind" in ('investor', 'advisor', 'park_developer', 'ipa')),
	CONSTRAINT "portal_organizations_status_check" CHECK ("status" in ('active', 'suspended')),
	CONSTRAINT "portal_organizations_province_check" CHECK ("province_code" is null or "province_code" ~ '^\d{2}$'),
	CONSTRAINT "portal_organizations_ipa_province_check" CHECK ("kind" <> 'ipa' or "province_code" is not null)
);
--> statement-breakpoint
CREATE TABLE "market_entry"."portal_users" (
	"user_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"org_id" uuid REFERENCES "market_entry"."portal_organizations"("org_id") ON DELETE set null,
	"display_name" text,
	"invited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	"disabled_at" timestamp with time zone,
	CONSTRAINT "portal_users_email_uq" UNIQUE ("email"),
	CONSTRAINT "portal_users_email_check" CHECK ("email" = lower("email") AND "email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
--> statement-breakpoint
CREATE TABLE "market_entry"."portal_login_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_login_tokens_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE INDEX "portal_login_tokens_email_idx" ON "market_entry"."portal_login_tokens" ("email", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE "market_entry"."portal_sessions" (
	"session_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "market_entry"."portal_users"("user_id") ON DELETE cascade,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_sessions_hash_check" CHECK ("session_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE INDEX "portal_sessions_user_idx" ON "market_entry"."portal_sessions" ("user_id");
--> statement-breakpoint
CREATE TABLE "market_entry"."partner_park_access" (
	"org_id" uuid NOT NULL REFERENCES "market_entry"."portal_organizations"("org_id") ON DELETE cascade,
	"park_id" uuid NOT NULL REFERENCES "market_entry"."industrial_parks"("park_id") ON DELETE cascade,
	"granted_by" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_park_access_pk" PRIMARY KEY ("org_id", "park_id")
);
--> statement-breakpoint
ALTER TABLE "market_entry"."industrial_parks"
	ADD COLUMN "power_capacity_mva" numeric,
	ADD COLUMN "water_supply_m3_day" numeric,
	ADD COLUMN "wastewater_capacity_m3_day" numeric,
	ADD COLUMN "specs_confirmed_at" date,
	ADD COLUMN "partner_org_id" uuid REFERENCES "market_entry"."portal_organizations"("org_id") ON DELETE set null,
	ADD CONSTRAINT "industrial_parks_specs_check" CHECK (
		coalesce("power_capacity_mva", 0) >= 0 AND coalesce("water_supply_m3_day", 0) >= 0 AND coalesce("wastewater_capacity_m3_day", 0) >= 0);
--> statement-breakpoint
CREATE TABLE "market_entry"."partner_submissions" (
	"submission_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "market_entry"."portal_organizations"("org_id") ON DELETE cascade,
	"park_code" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"submitted_by" uuid NOT NULL REFERENCES "market_entry"."portal_users"("user_id"),
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_reviewer" text,
	"first_reviewed_at" timestamp with time zone,
	"final_reviewer" text,
	"final_reviewed_at" timestamp with time zone,
	"review_note" text,
	CONSTRAINT "partner_submissions_status_check" CHECK ("status" in ('pending', 'reviewed', 'approved', 'rejected')),
	CONSTRAINT "partner_submissions_payload_check" CHECK (jsonb_typeof("payload") = 'object'),
	-- Four-eyes: the approving steward must differ from the first reviewer.
	CONSTRAINT "partner_submissions_four_eyes_check" CHECK ("final_reviewer" is null or "final_reviewer" <> "first_reviewer"),
	CONSTRAINT "partner_submissions_order_check" CHECK ("status" not in ('reviewed', 'approved') or "first_reviewer" is not null),
	CONSTRAINT "partner_submissions_approved_check" CHECK ("status" <> 'approved' or "final_reviewer" is not null)
);
--> statement-breakpoint
CREATE INDEX "partner_submissions_status_idx" ON "market_entry"."partner_submissions" ("status", "submitted_at");
--> statement-breakpoint
CREATE TABLE "market_entry"."site_survey_checklists" (
	"survey_id" uuid PRIMARY KEY NOT NULL REFERENCES "market_entry"."site_project_surveys"("survey_id") ON DELETE cascade,
	"items" jsonb NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_survey_checklists_items_check" CHECK (jsonb_typeof("items") = 'object')
);
--> statement-breakpoint
CREATE TABLE "market_entry"."site_survey_photos" (
	"photo_id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL REFERENCES "market_entry"."site_project_surveys"("survey_id") ON DELETE cascade,
	"taken_at" timestamp with time zone NOT NULL,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"accuracy_m" numeric,
	"caption" text,
	"mime" text NOT NULL,
	"bytes" bytea NOT NULL,
	"sha256" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_survey_photos_mime_check" CHECK ("mime" in ('image/jpeg', 'image/webp')),
	CONSTRAINT "site_survey_photos_size_check" CHECK (octet_length("bytes") BETWEEN 1 AND 3145728),
	CONSTRAINT "site_survey_photos_coords_check" CHECK (("latitude" is null) = ("longitude" is null))
);
--> statement-breakpoint
CREATE INDEX "site_survey_photos_survey_idx" ON "market_entry"."site_survey_photos" ("survey_id", "taken_at");
