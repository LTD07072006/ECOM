CREATE TABLE "market_entry"."market_actors" (
	"actor_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"geo_id" uuid NOT NULL,
	"sector" text NOT NULL,
	"actor_kind" text NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"latitude" double precision,
	"longitude" double precision,
	"channel_presence" text DEFAULT 'unknown' NOT NULL,
	"source_name" text NOT NULL,
	"source_url" text NOT NULL,
	"source_license" text NOT NULL,
	"license_verified" boolean DEFAULT false NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"verification_status" text DEFAULT 'draft' NOT NULL,
	"created_by" text NOT NULL,
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_actors_sector_check" CHECK ("market_entry"."market_actors"."sector" in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')),
	CONSTRAINT "market_actors_kind_check" CHECK ("market_entry"."market_actors"."actor_kind" in ('competitor', 'distributor', 'supplier', 'retail_chain', 'service_provider')),
	CONSTRAINT "market_actors_channel_check" CHECK ("market_entry"."market_actors"."channel_presence" in ('offline', 'online', 'omnichannel', 'b2b_direct', 'unknown')),
	CONSTRAINT "market_actors_lat_check" CHECK ("market_entry"."market_actors"."latitude" is null or ("market_entry"."market_actors"."latitude" >= 8 and "market_entry"."market_actors"."latitude" <= 24)),
	CONSTRAINT "market_actors_lon_check" CHECK ("market_entry"."market_actors"."longitude" is null or ("market_entry"."market_actors"."longitude" >= 102 and "market_entry"."market_actors"."longitude" <= 110)),
	CONSTRAINT "market_actors_coords_pair_check" CHECK (("market_entry"."market_actors"."latitude" is null and "market_entry"."market_actors"."longitude" is null) or ("market_entry"."market_actors"."latitude" is not null and "market_entry"."market_actors"."longitude" is not null)),
	CONSTRAINT "market_actors_url_check" CHECK ("market_entry"."market_actors"."source_url" ~ '^https://'),
	CONSTRAINT "market_actors_status_check" CHECK ("market_entry"."market_actors"."verification_status" in ('draft', 'verified', 'rejected', 'retired')),
	CONSTRAINT "market_actors_verified_four_eyes_check" CHECK ("market_entry"."market_actors"."verification_status" <> 'verified' or ("market_entry"."market_actors"."verified_by" is not null and "market_entry"."market_actors"."verified_by" <> "market_entry"."market_actors"."created_by" and "market_entry"."market_actors"."license_verified" = true and "market_entry"."market_actors"."is_demo" = false))
);
--> statement-breakpoint
ALTER TABLE "market_entry"."market_actors" ADD CONSTRAINT "market_actors_geo_id_geo_units_geo_id_fk" FOREIGN KEY ("geo_id") REFERENCES "market_entry"."geo_units"("geo_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "market_actors_geo_sector_status_idx" ON "market_entry"."market_actors" USING btree ("geo_id","sector","verification_status");--> statement-breakpoint
CREATE INDEX "market_actors_status_created_idx" ON "market_entry"."market_actors" USING btree ("verification_status","created_at");