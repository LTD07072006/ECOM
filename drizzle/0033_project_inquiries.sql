CREATE TABLE "market_entry"."project_inquiries" (
	"project_id" uuid NOT NULL REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade,
	"inquiry_id" uuid NOT NULL REFERENCES "market_entry"."investor_inquiries"("inquiry_id") ON DELETE cascade,
	"reference_code" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_inquiries_pk" PRIMARY KEY ("project_id", "inquiry_id")
);
