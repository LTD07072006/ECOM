CREATE TABLE "market_entry"."flood_sources" (
	"source_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"provider" text NOT NULL,
	"url" text NOT NULL,
	"return_period" text NOT NULL,
	"period_label" text NOT NULL,
	"resolution_m" numeric NOT NULL,
	"is_demo" boolean DEFAULT true NOT NULL,
	"coverage" geometry(MultiPolygon,4326) NOT NULL,
	CONSTRAINT "flood_sources_code_uq" UNIQUE("code"),
	CONSTRAINT "flood_sources_url_check" CHECK ("url" ~ '^https://'),
	CONSTRAINT "flood_sources_resolution_check" CHECK ("resolution_m" > 0),
	CONSTRAINT "flood_sources_coverage_valid_check" CHECK (ST_IsValid("coverage") AND ST_SRID("coverage") = 4326)
);
--> statement-breakpoint
CREATE TABLE "market_entry"."flood_hazard_zones" (
	"zone_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL REFERENCES "market_entry"."flood_sources"("source_id") ON DELETE cascade,
	"depth_class" text NOT NULL,
	"geom" geometry(MultiPolygon,4326) NOT NULL,
	CONSTRAINT "flood_hazard_zones_depth_class_check" CHECK ("depth_class" in ('low', 'medium', 'high', 'very_high')),
	CONSTRAINT "flood_hazard_zones_geom_valid_check" CHECK (ST_IsValid("geom") AND ST_SRID("geom") = 4326)
);
--> statement-breakpoint
CREATE INDEX "flood_sources_coverage_gist" ON "market_entry"."flood_sources" USING gist ("coverage");
--> statement-breakpoint
CREATE INDEX "flood_hazard_zones_geom_gist" ON "market_entry"."flood_hazard_zones" USING gist ("geom");
