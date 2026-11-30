CREATE TABLE "market_entry"."ai_drafts" (
	"draft_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"source_name" text NOT NULL,
	"source_sha256" text,
	"payload" jsonb NOT NULL,
	"model" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_by" text,
	"confirmed_at" timestamp with time zone,
	"applied_by" text,
	"applied_at" timestamp with time zone,
	CONSTRAINT "ai_drafts_kind_check" CHECK ("kind" in ('park_specs', 'legal_requirement', 'rfi_comparison')),
	CONSTRAINT "ai_drafts_status_check" CHECK ("status" in ('draft', 'confirmed', 'applied', 'discarded')),
	CONSTRAINT "ai_drafts_payload_check" CHECK (jsonb_typeof("payload") = 'object'),
	CONSTRAINT "ai_drafts_confirm_check" CHECK ("status" not in ('confirmed', 'applied') or "confirmed_by" is not null),
	-- Applying an AI draft to published data needs a second, different person.
	CONSTRAINT "ai_drafts_four_eyes_check" CHECK ("applied_by" is null or "applied_by" <> "confirmed_by")
);
--> statement-breakpoint
CREATE INDEX "ai_drafts_kind_subject_idx" ON "market_entry"."ai_drafts" ("kind", "subject", "created_at" DESC);
