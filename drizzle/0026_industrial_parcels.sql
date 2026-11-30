CREATE TABLE "market_entry"."industrial_parks" (
	"park_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text UNIQUE NOT NULL,
	"name" text NOT NULL,
	"province_code" text NOT NULL,
	"partner_name" text NOT NULL,
	"partner_url" text NOT NULL,
	"is_demo" boolean DEFAULT true NOT NULL,
	"boundary" geometry(MultiPolygon, 4326) NOT NULL,
	CONSTRAINT "industrial_parks_partner_url_check" CHECK ("partner_url" ~ '^https://'),
	CONSTRAINT "industrial_parks_boundary_valid_check" CHECK (ST_IsValid("boundary")),
	CONSTRAINT "industrial_parks_boundary_srid_check" CHECK (ST_SRID("boundary") = 4326)
);
--> statement-breakpoint
CREATE TABLE "market_entry"."industrial_parcels" (
	"parcel_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"park_id" uuid NOT NULL REFERENCES "market_entry"."industrial_parks"("park_id") ON DELETE cascade,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"area_m2" numeric NOT NULL,
	"lease_status" text NOT NULL,
	"expected_handover" date,
	"confirmed_at" date NOT NULL,
	"is_demo" boolean DEFAULT true NOT NULL,
	"boundary" geometry(MultiPolygon, 4326) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "industrial_parcels_kind_check" CHECK ("kind" in ('land', 'factory', 'warehouse')),
	CONSTRAINT "industrial_parcels_area_m2_check" CHECK ("area_m2" > 0),
	CONSTRAINT "industrial_parcels_lease_status_check" CHECK ("lease_status" in ('available', 'reserved', 'leased', 'unknown')),
	CONSTRAINT "industrial_parcels_boundary_valid_check" CHECK (ST_IsValid("boundary")),
	CONSTRAINT "industrial_parcels_boundary_srid_check" CHECK (ST_SRID("boundary") = 4326),
	CONSTRAINT "industrial_parcels_park_code_uq" UNIQUE ("park_id", "code")
);
--> statement-breakpoint
CREATE INDEX "industrial_parks_boundary_gist_idx" ON "market_entry"."industrial_parks" USING gist ("boundary");
--> statement-breakpoint
CREATE INDEX "industrial_parcels_boundary_gist_idx" ON "market_entry"."industrial_parcels" USING gist ("boundary");
--> statement-breakpoint
CREATE TABLE "market_entry"."industrial_parcel_events" (
	"event_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parcel_id" uuid NOT NULL REFERENCES "market_entry"."industrial_parcels"("parcel_id") ON DELETE cascade,
	"field" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "industrial_parcel_events_changed_at_idx" ON "market_entry"."industrial_parcel_events" ("changed_at");
