CREATE TABLE "market_entry"."project_email_deliveries" (
	"notification_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "project_email_deliveries_notification_id_user_id_pk" PRIMARY KEY("notification_id","user_id"),
	CONSTRAINT "project_email_deliveries_status_check" CHECK ("market_entry"."project_email_deliveries"."status" in ('pending', 'sent', 'failed', 'skipped')),
	CONSTRAINT "project_email_deliveries_attempts_check" CHECK ("market_entry"."project_email_deliveries"."attempts" between 0 and 5)
);
--> statement-breakpoint
CREATE TABLE "market_entry"."project_email_preferences" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"enabled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_email_preferences_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "market_entry"."flood_sources" ADD COLUMN "provenance" jsonb;--> statement-breakpoint
ALTER TABLE "market_entry"."project_email_deliveries" ADD CONSTRAINT "project_email_deliveries_notification_id_project_notifications_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "market_entry"."project_notifications"("notification_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_entry"."project_email_deliveries" ADD CONSTRAINT "project_email_deliveries_user_id_portal_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "market_entry"."portal_users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_entry"."project_email_preferences" ADD CONSTRAINT "project_email_preferences_project_id_site_projects_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "market_entry"."site_projects"("project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_entry"."project_email_preferences" ADD CONSTRAINT "project_email_preferences_user_id_portal_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "market_entry"."portal_users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_email_deliveries_pending_idx" ON "market_entry"."project_email_deliveries" USING btree ("next_attempt_at") WHERE "market_entry"."project_email_deliveries"."status" = 'pending';