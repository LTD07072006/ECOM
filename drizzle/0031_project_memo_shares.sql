CREATE TABLE "market_entry"."project_memo_shares" (
	"share_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"label" text NOT NULL,
	"token_hash" text NOT NULL,
	"password_salt" text NOT NULL,
	"password_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"view_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "project_memo_shares_token_hash_uq" UNIQUE ("token_hash"),
	CONSTRAINT "project_memo_shares_token_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "project_memo_shares_label_check" CHECK (char_length("label") BETWEEN 1 AND 160),
	CONSTRAINT "project_memo_shares_payload_check" CHECK (jsonb_typeof("payload") = 'object'),
	CONSTRAINT "project_memo_shares_expiry_check" CHECK ("expires_at" > "created_at" AND "expires_at" <= "created_at" + interval '31 days')
);
--> statement-breakpoint
CREATE INDEX "project_memo_shares_project_idx" ON "market_entry"."project_memo_shares" ("project_id", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE "market_entry"."project_memo_sessions" (
	"session_hash" text PRIMARY KEY NOT NULL,
	"share_id" uuid NOT NULL REFERENCES "market_entry"."project_memo_shares"("share_id") ON DELETE cascade,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_memo_sessions_hash_check" CHECK ("session_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE INDEX "project_memo_sessions_share_idx" ON "market_entry"."project_memo_sessions" ("share_id");
