CREATE TABLE "market_entry"."fx_reference_rates" (
	"rate_type" text NOT NULL,
	"currency" text NOT NULL,
	"vnd_per_unit" numeric(18, 6) NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"document_no" text,
	"source_code" text DEFAULT 'SBV' NOT NULL,
	"source_url" text NOT NULL,
	"retrieved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_reference_rates_pk" PRIMARY KEY("rate_type", "currency", "valid_from"),
	CONSTRAINT "fx_reference_rates_type_check" CHECK ("rate_type" in ('sbv_central', 'sbv_tax_cross')),
	CONSTRAINT "fx_reference_rates_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "fx_reference_rates_value_check" CHECK ("vnd_per_unit" > 0),
	CONSTRAINT "fx_reference_rates_dates_check" CHECK ("valid_to" >= "valid_from"),
	CONSTRAINT "fx_reference_rates_url_check" CHECK ("source_url" ~ '^https://')
);
--> statement-breakpoint
CREATE INDEX "fx_reference_rates_currency_period_idx" ON "market_entry"."fx_reference_rates" ("currency", "valid_from", "valid_to");
