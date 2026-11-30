CREATE TABLE "market_entry"."project_rfis" (
	"rfi_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"title" text NOT NULL,
	"questions" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"due_date" date,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_rfis_title_check" CHECK (char_length("title") BETWEEN 3 AND 200),
	CONSTRAINT "project_rfis_questions_check" CHECK (jsonb_typeof("questions") = 'array'),
	CONSTRAINT "project_rfis_status_check" CHECK ("status" in ('draft', 'sent', 'closed'))
);
--> statement-breakpoint
CREATE INDEX "project_rfis_project_idx" ON "market_entry"."project_rfis" ("project_id");
--> statement-breakpoint
CREATE TABLE "market_entry"."project_rfi_recipients" (
	"recipient_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfi_id" uuid NOT NULL REFERENCES "market_entry"."project_rfis"("rfi_id") ON DELETE cascade,
	"candidate_id" uuid NOT NULL REFERENCES "market_entry"."site_project_candidates"("candidate_id") ON DELETE cascade,
	"contact_label" text NOT NULL,
	"token_hash" text UNIQUE NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "project_rfi_recipients_token_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "project_rfi_recipients_status_check" CHECK ("status" in ('pending', 'responded', 'declined')),
	CONSTRAINT "project_rfi_recipients_rfi_candidate_uq" UNIQUE ("rfi_id", "candidate_id")
);
--> statement-breakpoint
CREATE INDEX "project_rfi_recipients_rfi_idx" ON "market_entry"."project_rfi_recipients" ("rfi_id");
--> statement-breakpoint
CREATE TABLE "market_entry"."project_rfi_answers" (
	"recipient_id" uuid NOT NULL REFERENCES "market_entry"."project_rfi_recipients"("recipient_id") ON DELETE cascade,
	"question_id" text NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "project_rfi_answers_pk" PRIMARY KEY ("recipient_id", "question_id")
);
