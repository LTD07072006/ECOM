import { sql } from "drizzle-orm";
import type { SegmentProfile } from "../features/decision/survey-framework";
import type { ProjectCandidate } from "../features/projects/candidates";
import {
	boolean,
	check,
	customType,
	date,
	doublePrecision,
	foreignKey,
	index,
	integer,
	jsonb,
	numeric,
	pgSchema,
	primaryKey,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

export const marketEntry = pgSchema("market_entry");

export const apiQuotas = marketEntry.table("api_quotas", {
	route: text("route").primaryKey(),
	windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
	requests: integer("requests").notNull(),
});

export const inquiryRetentionRuns = marketEntry.table(
	"inquiry_retention_runs",
	{
		runId: uuid("run_id").defaultRandom().primaryKey(),
		startedAt: timestamp("started_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		finishedAt: timestamp("finished_at", { withTimezone: true }),
		status: text("status").notNull(),
		inquiriesProcessed: integer("inquiries_processed"),
		snapshotsProcessed: integer("snapshots_processed"),
	},
	(table) => [
		index("inquiry_retention_runs_started_idx").on(table.startedAt),
		check(
			"inquiry_retention_runs_status_check",
			sql`${table.status} in ('running', 'succeeded', 'failed')`,
		),
	],
);

export const apiClientQuotas = marketEntry.table(
	"api_client_quotas",
	{
		route: text("route").notNull(),
		clientKey: text("client_key").notNull(),
		windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
		requests: integer("requests").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.route, table.clientKey] }),
		index("api_client_quotas_window_idx").on(table.windowStart),
	],
);

export const apiObservabilityBuckets = marketEntry.table(
	"api_observability_buckets",
	{
		bucketStart: timestamp("bucket_start", { withTimezone: true }).notNull(),
		route: text("route").notNull(),
		provider: text("provider").notNull(),
		status: integer("status").notNull(),
		requests: integer("requests").notNull().default(0),
		errors: integer("errors").notNull().default(0),
		quota: integer("quota").notNull().default(0),
		fallbacks: integer("fallbacks").notNull().default(0),
		cacheHits: integer("cache_hits").notNull().default(0),
		cacheMisses: integer("cache_misses").notNull().default(0),
		latencies: jsonb("latencies").notNull().default(sql`'[]'::jsonb`),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		primaryKey({
			name: "api_observability_buckets_pkey",
			columns: [table.bucketStart, table.route, table.provider, table.status],
		}),
		index("api_observability_buckets_route_idx").on(
			table.route,
			table.bucketStart,
		),
		index("api_observability_buckets_created_idx").on(table.createdAt),
	],
);

export const investorInquiries = marketEntry.table(
	"investor_inquiries",
	{
		inquiryId: uuid("inquiry_id").defaultRandom().primaryKey(),
		referenceCode: text("reference_code").notNull().unique(),
		email: text("email"),
		message: text("message"),
		name: text("name"),
		organization: text("organization"),
		country: text("country"),
		sector: text("sector"),
		geographyIds: uuid("geography_ids")
			.array()
			.notNull()
			.default(sql`ARRAY[]::uuid[]`),
		provenance: jsonb("provenance").notNull(),
		scenarioSnapshot: jsonb("scenario_snapshot"),
		status: text("status").notNull().default("new"),
		closeReason: text("close_reason"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		retentionAt: timestamp("retention_at", { withTimezone: true }).notNull(),
		anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
	},
	(table) => [
		index("investor_inquiries_status_updated_idx").on(
			table.status,
			table.updatedAt,
		),
		index("investor_inquiries_created_at_idx").on(table.createdAt),
		index("investor_inquiries_geography_ids_idx").using(
			"gin",
			table.geographyIds,
		),
		check(
			"inquiry_status_check",
			sql`${table.status} in ('new', 'contacted', 'qualified', 'closed')`,
		),
		check(
			"inquiry_close_reason_check",
			sql`${table.closeReason} is null or ${table.closeReason} in ('spam', 'duplicate', 'out_of_scope', 'resolved')`,
		),
		check(
			"inquiry_closed_reason_required_check",
			sql`(${table.status} = 'closed') = (${table.closeReason} is not null)`,
		),
		check(
			"inquiry_email_length_check",
			sql`${table.email} is null or length(${table.email}) between 3 and 254`,
		),
		check(
			"inquiry_message_length_check",
			sql`${table.message} is null or length(${table.message}) between 10 and 5000`,
		),
		check(
			"investor_inquiries_retention_cap_check",
			sql`${table.retentionAt} <= ((${table.createdAt} AT TIME ZONE 'UTC' + interval '2 years') AT TIME ZONE 'UTC')`,
		),
	],
);

export const decisionScenarioSnapshots = marketEntry.table(
	"decision_scenario_snapshots",
	{
		snapshotId: uuid("snapshot_id").defaultRandom().primaryKey(),
		formulaVersion: text("formula_version").notNull(),
		datasetRelease: text("dataset_release").notNull(),
		geographyRelease: text("geography_release").notNull(),
		surveyRelease: text("survey_release").notNull(),
		sector: text("sector").notNull(),
		filters: jsonb("filters").notNull(),
		weights: jsonb("weights").notNull(),
		result: jsonb("result").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("decision_scenario_snapshots_created_idx").on(table.createdAt),
		index("decision_scenario_snapshots_release_idx").on(
			table.datasetRelease,
			table.geographyRelease,
			table.surveyRelease,
		),
		check(
			"decision_scenario_snapshots_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
	],
);

export const investmentProjects = marketEntry.table(
	"investment_projects",
	{
		projectId: uuid("project_id").defaultRandom().primaryKey(),
		name: text("name").notNull(),
		sector: text("sector").notNull(),
		criteria: text("criteria").default("").notNull(),
		shortlistIds: jsonb("shortlist_ids")
			.$type<string[]>()
			.default([])
			.notNull(),
		candidateSites: jsonb("candidate_sites")
			.$type<ProjectCandidate[]>()
			.default([])
			.notNull(),
		inventoryIds: jsonb("inventory_ids")
			.$type<string[]>()
			.default([])
			.notNull(),
		snapshotId: uuid("snapshot_id"),
		visitDate: date("visit_date"),
		visitRoute: jsonb("visit_route"),
		revision: integer("revision").default(1).notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		foreignKey({
			name: "investment_projects_snapshot_fk",
			columns: [table.snapshotId],
			foreignColumns: [decisionScenarioSnapshots.snapshotId],
		}).onDelete("set null"),
		check(
			"investment_projects_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise')`,
		),
		check(
			"investment_projects_name_check",
			sql`char_length(${table.name}) between 1 and 120`,
		),
		check(
			"investment_projects_criteria_check",
			sql`char_length(${table.criteria}) <= 2000`,
		),
		check(
			"investment_projects_shortlist_check",
			sql`jsonb_typeof(${table.shortlistIds}) = 'array' and jsonb_array_length(${table.shortlistIds}) <= 20`,
		),
		check(
			"investment_projects_candidates_check",
			sql`jsonb_typeof(${table.candidateSites}) = 'array' and jsonb_array_length(${table.candidateSites}) <= 500`,
		),
		check(
			"investment_projects_inventory_check",
			sql`jsonb_typeof(${table.inventoryIds}) = 'array' and jsonb_array_length(${table.inventoryIds}) <= 30`,
		),
	],
);

export const investmentProjectAccess = marketEntry.table(
	"investment_project_access",
	{
		accessId: uuid("access_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id").notNull(),
		label: text("label").notNull(),
		role: text("role").notNull(),
		browserHash: text("browser_hash"),
		inviteHash: text("invite_hash").unique(),
		expiresAt: timestamp("expires_at", { withTimezone: true }),
		revokedAt: timestamp("revoked_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		foreignKey({
			name: "investment_project_access_project_fk",
			columns: [table.projectId],
			foreignColumns: [investmentProjects.projectId],
		}).onDelete("cascade"),
		index("investment_project_access_project_idx").on(table.projectId),
		uniqueIndex("investment_project_access_owner_idx")
			.on(table.projectId)
			.where(sql`${table.role} = 'owner'`),
		uniqueIndex("investment_project_access_browser_idx")
			.on(table.browserHash, table.projectId)
			.where(
				sql`${table.browserHash} is not null and ${table.revokedAt} is null`,
			),
		check(
			"investment_project_access_role_check",
			sql`${table.role} in ('owner', 'editor', 'viewer')`,
		),
		check(
			"investment_project_access_label_check",
			sql`char_length(${table.label}) between 1 and 80`,
		),
		check(
			"investment_project_access_credential_check",
			sql`
			(${table.browserHash} is not null and ${table.inviteHash} is null and ${table.expiresAt} is null)
			or (${table.browserHash} is null and ${table.inviteHash} is not null and ${table.expiresAt} is not null and ${table.role} <> 'owner')
		`,
		),
	],
);

export const inquiryAudit = marketEntry.table(
	"inquiry_audit",
	{
		eventId: uuid("event_id").defaultRandom().primaryKey(),
		inquiryId: uuid("inquiry_id")
			.notNull()
			.references(() => investorInquiries.inquiryId),
		actor: text("actor").notNull(),
		action: text("action").notNull(),
		fromStatus: text("from_status"),
		toStatus: text("to_status"),
		note: text("note"),
		noticeVersion: text("notice_version"),
		happenedAt: timestamp("happened_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("inquiry_audit_inquiry_happened_idx").on(
			table.inquiryId,
			table.happenedAt,
		),
		check(
			"inquiry_audit_action_check",
			sql`${table.action} in ('submitted', 'status_changed', 'note_added', 'anonymized')`,
		),
		check(
			"inquiry_audit_note_length_check",
			sql`${table.note} is null or length(${table.note}) between 1 and 5000`,
		),
	],
);

export const inquiryAccessAudit = marketEntry.table(
	"inquiry_access_audit",
	{
		accessId: uuid("access_id").defaultRandom().primaryKey(),
		actor: text("actor").notNull(),
		action: text("action").notNull(),
		inquiryId: uuid("inquiry_id"),
		rowCount: integer("row_count"),
		ticketRef: text("ticket_ref"),
		happenedAt: timestamp("happened_at", { withTimezone: true })
			.default(sql`clock_timestamp()`)
			.notNull(),
	},
	(table) => [
		foreignKey({
			name: "inquiry_access_audit_inquiry_fkey",
			columns: [table.inquiryId],
			foreignColumns: [investorInquiries.inquiryId],
		}).onDelete("set null"),
		index("inquiry_access_audit_happened_idx").on(table.happenedAt),
		check(
			"inquiry_access_audit_action_check",
			sql`${table.action} in ('viewed_detail', 'exported_live_csv', 'erased_by_request', 'consent_withdrawn')`,
		),
		check(
			"inquiry_access_audit_row_count_check",
			sql`${table.rowCount} is null or ${table.rowCount} >= 0`,
		),
		check(
			"inquiry_access_audit_ticket_ref_check",
			sql`${table.ticketRef} is null or char_length(${table.ticketRef}) between 3 and 64`,
		),
	],
);

export const inquiryNotifications = marketEntry.table(
	"inquiry_notifications",
	{
		notificationId: uuid("notification_id").defaultRandom().primaryKey(),
		inquiryId: uuid("inquiry_id").notNull(),
		kind: text("kind").notNull(),
		locale: text("locale").notNull().default("en"),
		status: text("status").notNull().default("pending"),
		attempts: integer("attempts").notNull().default(0),
		lastError: text("last_error"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		sentAt: timestamp("sent_at", { withTimezone: true }),
	},
	(table) => [
		foreignKey({
			name: "inquiry_notifications_inquiry_fkey",
			columns: [table.inquiryId],
			foreignColumns: [investorInquiries.inquiryId],
		}).onDelete("cascade"),
		unique("inquiry_notifications_inquiry_kind_key").on(
			table.inquiryId,
			table.kind,
		),
		index("inquiry_notifications_status_created_idx").on(
			table.status,
			table.createdAt,
		),
		check(
			"inquiry_notifications_kind_check",
			sql`${table.kind} in ('acknowledgement', 'steward_alert')`,
		),
		check(
			"inquiry_notifications_status_check",
			sql`${table.status} in ('pending', 'sent', 'failed', 'skipped')`,
		),
		check(
			"inquiry_notifications_locale_check",
			sql`${table.locale} in ('vi', 'en')`,
		),
		check(
			"inquiry_notifications_attempts_check",
			sql`${table.attempts} between 0 and 10`,
		),
	],
);

const geometry = customType<{ data: string; driverData: string }>({
	dataType() {
		return "geometry";
	},
});

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const inquirySnapshotPrivacyKey = marketEntry.table(
	"inquiry_snapshot_privacy_key",
	{
		id: boolean("id").primaryKey().default(true),
		key: bytea("key").notNull(),
	},
	(table) => [check("inquiry_snapshot_privacy_key_id_check", sql`${table.id}`)],
);

export const inquiryReportSnapshots = marketEntry.table(
	"inquiry_report_snapshots",
	{
		snapshotId: uuid("snapshot_id").defaultRandom().primaryKey(),
		periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
		periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
		filters: jsonb("filters").notNull(),
		metrics: jsonb("metrics").notNull(),
		timeZone: text("time_zone").notNull().default("Asia/Ho_Chi_Minh"),
		formulaVersion: text("formula_version")
			.notNull()
			.default("inquiry-funnel-v4"),
		correctsSnapshotId: uuid("corrects_snapshot_id"),
		retentionAt: timestamp("retention_at", { withTimezone: true })
			.notNull()
			.default(sql`now() + interval '2 years'`),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("inquiry_report_snapshots_period_idx").on(
			table.periodStart,
			table.periodEnd,
		),
		foreignKey({
			name: "inquiry_report_snapshots_corrects_fk",
			columns: [table.correctsSnapshotId],
			foreignColumns: [table.snapshotId],
		}),
	],
);

export const inquiryReportSnapshotAudit = marketEntry.table(
	"inquiry_report_snapshot_audit",
	{
		eventId: uuid("event_id").defaultRandom().primaryKey(),
		snapshotId: uuid("snapshot_id").notNull(),
		actor: text("actor").notNull(),
		action: text("action").notNull(),
		happenedAt: timestamp("happened_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		foreignKey({
			name: "inquiry_report_snapshot_audit_snapshot_fk",
			columns: [table.snapshotId],
			foreignColumns: [inquiryReportSnapshots.snapshotId],
		}),
		index("inquiry_report_snapshot_audit_snapshot_idx").on(
			table.snapshotId,
			table.happenedAt,
		),
		check(
			"inquiry_report_snapshot_audit_action_check",
			sql`${table.action} in ('created', 'exported', 'compared')`,
		),
	],
);

export const sourceRegistry = marketEntry.table(
	"source_registry",
	{
		sourceId: uuid("source_id").defaultRandom().primaryKey(),
		publisher: text("publisher").notNull(),
		title: text("title").notNull(),
		url: text("url"),
		sourceType: text("source_type").notNull(),
		license: text("license").notNull(),
		accessRight: text("access_right").notNull(),
		collectedAt: timestamp("collected_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		verifiedAt: timestamp("verified_at", { withTimezone: true }),
		citationText: text("citation_text").notNull(),
		status: text("status").default("active").notNull(),
	},
	(table) => [
		check(
			"source_type_check",
			sql`${table.sourceType} in ('official', 'survey', 'partner', 'model', 'manual')`,
		),
		check(
			"access_right_check",
			sql`${table.accessRight} in ('public', 'internal', 'restricted')`,
		),
		check(
			"source_status_check",
			sql`${table.status} in ('active', 'expired', 'revoked')`,
		),
		check("source_license_check", sql`btrim(${table.license}) <> ''`),
	],
);

export const datasetVersions = marketEntry.table(
	"dataset_versions",
	{
		datasetVersionId: uuid("dataset_version_id").defaultRandom().primaryKey(),
		sourceId: uuid("source_id")
			.notNull()
			.references(() => sourceRegistry.sourceId),
		datasetCode: text("dataset_code").notNull(),
		versionLabel: text("version_label").notNull(),
		checksum: text("checksum"),
		publishedAt: timestamp("published_at", { withTimezone: true }),
		ownerName: text("owner_name"),
		dataAsOf: date("data_as_of"),
		reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
		reviewDueAt: timestamp("review_due_at", { withTimezone: true }),
		publicationStatus: text("publication_status").default("draft").notNull(),
	},
	(table) => [
		unique("dataset_source_code_version_unique").on(
			table.sourceId,
			table.datasetCode,
			table.versionLabel,
		),
		unique("dataset_source_identity_unique").on(
			table.datasetVersionId,
			table.sourceId,
		),
		check(
			"dataset_publication_status_check",
			sql`${table.publicationStatus} in ('draft', 'validated', 'published', 'retired')`,
		),
		check(
			"dataset_review_dates_check",
			sql`${table.reviewDueAt} >= ${table.reviewedAt}`,
		),
		check(
			"dataset_validation_metadata_check",
			sql`${table.publicationStatus} not in ('validated', 'published') or (
    nullif(btrim(${table.ownerName}), '') is not null and ${table.dataAsOf} is not null
    and ${table.reviewedAt} is not null and ${table.reviewDueAt} is not null
    and (${table.checksum} ~ '^[a-f0-9]{64}$') is true
  )`,
		),
		check(
			"dataset_publication_date_check",
			sql`${table.publicationStatus} <> 'published' or ${table.publishedAt} is not null`,
		),
	],
);

export const releaseBatches = marketEntry.table(
	"release_batches",
	{
		id: uuid("batch_id").defaultRandom().primaryKey(),
		kind: text("kind").notNull(),
		geographyCode: text("geography_code").notNull(),
		fingerprint: text("fingerprint").notNull().unique(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"release_batch_kind_check",
			sql`${table.kind} in ('foundation', 'wave2')`,
		),
	],
);

export const releaseMembers = marketEntry.table(
	"release_members",
	{
		batchId: uuid("batch_id")
			.notNull()
			.references(() => releaseBatches.id),
		datasetId: uuid("dataset_version_id").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.batchId, table.datasetId] }),
		foreignKey({
			name: "release_members_dataset_version_fkey",
			columns: [table.datasetId],
			foreignColumns: [datasetVersions.datasetVersionId],
		}),
	],
);

export const releaseAudit = marketEntry.table(
	"release_audit",
	{
		id: uuid("event_id").defaultRandom().primaryKey(),
		batchId: uuid("batch_id")
			.notNull()
			.references(() => releaseBatches.id),
		action: text("action").notNull(),
		actor: text("actor").notNull(),
		note: text("note"),
		happenedAt: timestamp("happened_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		unique("release_audit_batch_action_unique").on(table.batchId, table.action),
		check(
			"release_audit_action_check",
			sql`${table.action} in ('import', 'approve', 'publish', 'retire', 'local_publish')`,
		),
	],
);

export const geographyVersions = marketEntry.table(
	"geography_versions",
	{
		geographyVersionId: uuid("geography_version_id")
			.defaultRandom()
			.primaryKey(),
		authoritySourceId: uuid("authority_source_id").notNull(),
		datasetVersionId: uuid("dataset_version_id"),
		code: text("code").notNull().unique(),
		name: text("name").notNull(),
		effectiveFrom: date("effective_from").notNull(),
		effectiveTo: date("effective_to"),
		status: text("status").default("draft").notNull(),
	},
	(table) => [
		check(
			"geography_status_check",
			sql`${table.status} in ('draft', 'active', 'retired')`,
		),
		check(
			"geography_dates_check",
			sql`${table.effectiveTo} is null or ${table.effectiveTo} >= ${table.effectiveFrom}`,
		),
		foreignKey({
			name: "geography_versions_authority_source_fkey",
			columns: [table.authoritySourceId],
			foreignColumns: [sourceRegistry.sourceId],
		}),
		foreignKey({
			name: "geography_dataset_source_fkey",
			columns: [table.datasetVersionId, table.authoritySourceId],
			foreignColumns: [
				datasetVersions.datasetVersionId,
				datasetVersions.sourceId,
			],
		}),
	],
);

export const geoUnits = marketEntry.table(
	"geo_units",
	{
		geoId: uuid("geo_id").defaultRandom().primaryKey(),
		geographyVersionId: uuid("geography_version_id").notNull(),
		adminCode: text("admin_code").notNull(),
		name: text("name").notNull(),
		displayName: text("display_name").notNull(),
		normalizedName: text("normalized_name").notNull(),
		level: text("level").notNull(),
		parentGeoId: uuid("parent_geo_id"),
		validFrom: date("valid_from").notNull(),
		validTo: date("valid_to"),
		latitude: numeric("latitude", { precision: 9, scale: 6 }),
		longitude: numeric("longitude", { precision: 9, scale: 6 }),
		geom: geometry("geom"),
		geometryStatus: text("geometry_status").default("point_only").notNull(),
		parentLevel: text("parent_level").generatedAlwaysAs(
			sql`CASE level WHEN 'province' THEN 'country' WHEN 'commune' THEN 'province' END`,
		),
	},
	(table) => [
		unique("geo_units_version_admin_unique").on(
			table.geographyVersionId,
			table.adminCode,
		),
		index("geo_units_normalized_name_idx").on(table.normalizedName),
		index("geo_units_parent_idx").on(table.parentGeoId),
		check(
			"geo_level_check",
			sql`${table.level} in ('country', 'province', 'commune')`,
		),
		check(
			"geo_geometry_status_check",
			sql`${table.geometryStatus} in ('not_available', 'point_only', 'boundary_available', 'boundary_verified', 'restricted')`,
		),
		check(
			"geo_dates_check",
			sql`${table.validTo} is null or ${table.validTo} >= ${table.validFrom}`,
		),
		unique("geo_units_identity_unique").on(
			table.geoId,
			table.geographyVersionId,
			table.level,
		),
		check(
			"geo_units_parent_check",
			sql`(${table.level} = 'country') = (${table.parentGeoId} IS NULL)`,
		),
		check(
			"geo_units_coordinates_check",
			sql`(${table.latitude} IS NULL AND ${table.longitude} IS NULL) OR (${table.latitude} BETWEEN -90 AND 90 AND ${table.longitude} BETWEEN -180 AND 180)`,
		),
		check(
			"geo_units_geometry_check",
			sql`${table.geom} IS NULL OR (ST_SRID(${table.geom}) = 4326 AND ST_IsValid(${table.geom}))`,
		),
		foreignKey({
			name: "geo_units_geography_version_fkey",
			columns: [table.geographyVersionId],
			foreignColumns: [geographyVersions.geographyVersionId],
		}),
		foreignKey({
			name: "geo_units_parent_fkey",
			columns: [table.parentGeoId, table.geographyVersionId, table.parentLevel],
			foreignColumns: [table.geoId, table.geographyVersionId, table.level],
		}),
	],
);

export const geoBoundaries = marketEntry.table(
	"geo_boundaries",
	{
		geoId: uuid("geo_id")
			.notNull()
			.references(() => geoUnits.geoId),
		datasetVersionId: uuid("dataset_version_id").notNull(),
		geom: geometry("geom").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.geoId, table.datasetVersionId] }),
		foreignKey({
			name: "geo_boundaries_dataset_version_fkey",
			columns: [table.datasetVersionId],
			foreignColumns: [datasetVersions.datasetVersionId],
		}),
		check(
			"geo_boundaries_geometry_check",
			sql`ST_SRID(${table.geom}) = 4326 AND ST_NDims(${table.geom}) = 2
    AND ST_GeometryType(${table.geom}) IN ('ST_Polygon', 'ST_MultiPolygon')
    AND NOT ST_IsEmpty(${table.geom}) AND ST_IsValid(${table.geom})`,
		),
	],
);

export const infrastructureKinds = [
	"airport",
	"seaport",
	"industrial_park",
	"icd",
	"expressway_node",
] as const;
export type InfrastructureKind = (typeof infrastructureKinds)[number];

export const infrastructurePois = marketEntry.table(
	"infrastructure_pois",
	{
		datasetVersionId: uuid("dataset_version_id").notNull(),
		geoId: uuid("geo_id").notNull(),
		sourceKey: text("source_key").notNull(),
		name: text("name").notNull(),
		code: text("code"),
		kind: text("kind").notNull(),
		airportClassification: text("airport_classification"),
		operationalStatus: text("operational_status"),
		portType: text("port_type"),
		classificationSourceUrl: text("classification_source_url"),
		referenceUrl: text("reference_url").notNull(),
		geom: geometry("geom").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.datasetVersionId, table.sourceKey] }),
		foreignKey({
			name: "infrastructure_pois_dataset_fkey",
			columns: [table.datasetVersionId],
			foreignColumns: [datasetVersions.datasetVersionId],
		}),
		foreignKey({
			name: "infrastructure_pois_geo_fkey",
			columns: [table.geoId],
			foreignColumns: [geoUnits.geoId],
		}),
		index("infrastructure_pois_geo_idx").on(table.geoId),
		check(
			"infrastructure_pois_kind_check",
			sql`${table.kind} in ('airport', 'seaport', 'industrial_park', 'icd', 'expressway_node')`,
		),
		check(
			"infrastructure_pois_point_check",
			sql`CASE WHEN ST_SRID(${table.geom}) = 4326
    AND ST_NDims(${table.geom}) = 2 AND ST_GeometryType(${table.geom}) = 'ST_Point' AND NOT ST_IsEmpty(${table.geom})
    THEN ST_X(${table.geom}) BETWEEN -180 AND 180 AND ST_Y(${table.geom}) BETWEEN -90 AND 90 ELSE false END`,
		),
		check(
			"infrastructure_pois_airport_classification_check",
			sql`${table.airportClassification} is null or ${table.airportClassification} in ('international', 'domestic')`,
		),
		check(
			"infrastructure_pois_operational_status_check",
			sql`${table.operationalStatus} is null or ${table.operationalStatus} in ('operational', 'planned', 'not_operational')`,
		),
		check(
			"infrastructure_pois_port_type_check",
			sql`${table.portType} is null or ${table.portType} in ('deep_sea', 'coastal', 'river', 'container_terminal')`,
		),
		check(
			"infrastructure_pois_classification_source_url_check",
			sql`${table.classificationSourceUrl} is null or ${table.classificationSourceUrl} ~ '^https://'`,
		),
	],
);

export const indicatorDefinitions = marketEntry.table(
	"indicator_definitions",
	{
		indicatorId: uuid("indicator_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		label: text("label").notNull(),
		description: text("description").notNull(),
		domain: text("domain").notNull(),
		valueType: text("value_type").notNull(),
		unit: text("unit").notNull(),
		periodType: text("period_type").notNull(),
		polarity: text("polarity").default("context_only").notNull(),
		isProxy: boolean("is_proxy").default(false).notNull(),
		scoreEligible: boolean("score_eligible").default(false).notNull(),
		status: text("status").default("draft").notNull(),
	},
	(table) => [
		unique("indicator_unit_value_type_unique").on(
			table.indicatorId,
			table.unit,
			table.valueType,
		),
		check(
			"indicator_value_type_check",
			sql`${table.valueType} in ('integer', 'decimal', 'percent', 'text', 'category')`,
		),
		check(
			"indicator_period_type_check",
			sql`${table.periodType} in ('point', 'month', 'quarter', 'year', 'survey')`,
		),
		check(
			"indicator_polarity_check",
			sql`${table.polarity} in ('higher', 'lower', 'neutral', 'context_only')`,
		),
		check(
			"indicator_score_check",
			sql`${table.polarity} <> 'context_only' or not ${table.scoreEligible}`,
		),
		check(
			"indicator_status_check",
			sql`${table.status} in ('draft', 'active', 'retired')`,
		),
		check("indicator_unit_check", sql`btrim(${table.unit}) <> ''`),
	],
);

export const observations = marketEntry.table(
	"observations",
	{
		observationId: uuid("observation_id").defaultRandom().primaryKey(),
		geoId: uuid("geo_id")
			.notNull()
			.references(() => geoUnits.geoId),
		indicatorId: uuid("indicator_id")
			.notNull()
			.references(() => indicatorDefinitions.indicatorId),
		periodStart: date("period_start").notNull(),
		periodEnd: date("period_end").notNull(),
		periodLabel: text("period_label").notNull(),
		valueNumeric: numeric("value_numeric"),
		valueText: text("value_text"),
		valueType: text("value_type").notNull(),
		unit: text("unit").notNull(),
		scope: text("scope").notNull(),
		sourceId: uuid("source_id")
			.notNull()
			.references(() => sourceRegistry.sourceId),
		datasetVersionId: uuid("dataset_version_id").notNull(),
		qualityStatus: text("quality_status").notNull(),
		missingReason: text("missing_reason"),
		verifiedAt: timestamp("verified_at", { withTimezone: true }),
		methodNote: text("method_note"),
		limitations: text("limitations"),
	},
	(table) => [
		unique("observations_natural_key").on(
			table.geoId,
			table.indicatorId,
			table.periodStart,
			table.periodEnd,
			table.scope,
			table.datasetVersionId,
		),
		index("observations_indicator_period_idx").on(
			table.indicatorId,
			table.periodStart,
			table.periodEnd,
		),
		check(
			"observation_quality_check",
			sql`${table.qualityStatus} in ('verified', 'supported', 'unavailable')`,
		),
		check(
			"observation_missing_reason_check",
			sql`${table.missingReason} is null or ${table.missingReason} in ('no_data', 'not_applicable', 'not_comparable', 'restricted')`,
		),
		check(
			"observation_period_check",
			sql`${table.periodEnd} >= ${table.periodStart}`,
		),
		check("observation_scope_check", sql`btrim(${table.scope}) <> ''`),
		foreignKey({
			name: "observations_dataset_version_fkey",
			columns: [table.datasetVersionId],
			foreignColumns: [datasetVersions.datasetVersionId],
		}),
		foreignKey({
			name: "observations_indicator_fkey",
			columns: [table.indicatorId, table.unit, table.valueType],
			foreignColumns: [
				indicatorDefinitions.indicatorId,
				indicatorDefinitions.unit,
				indicatorDefinitions.valueType,
			],
		}),
		foreignKey({
			name: "observations_dataset_source_fkey",
			columns: [table.datasetVersionId, table.sourceId],
			foreignColumns: [
				datasetVersions.datasetVersionId,
				datasetVersions.sourceId,
			],
		}),
		check(
			"observations_value_check",
			sql`CASE
    WHEN ${table.qualityStatus} = 'unavailable' THEN ${table.valueNumeric} IS NULL AND ${table.valueText} IS NULL AND ${table.missingReason} IS NOT NULL
    WHEN ${table.valueType} IN ('text', 'category') THEN ${table.valueNumeric} IS NULL AND ${table.valueText} IS NOT NULL AND btrim(${table.valueText}) <> '' AND ${table.missingReason} IS NULL
    ELSE ${table.valueNumeric} IS NOT NULL AND ${table.valueText} IS NULL AND ${table.missingReason} IS NULL
      AND ${table.valueNumeric} > '-Infinity'::numeric AND ${table.valueNumeric} < 'Infinity'::numeric
      AND (${table.valueType} <> 'integer' OR ${table.valueNumeric} = trunc(${table.valueNumeric}))
      AND (${table.valueType} <> 'percent' OR ${table.valueNumeric} BETWEEN 0 AND 100)
    END`,
		),
	],
);

export const legalReferences = marketEntry.table(
	"legal_references",
	{
		legalReferenceId: uuid("legal_reference_id").defaultRandom().primaryKey(),
		documentCode: text("document_code").notNull().unique(),
		titleVi: text("title_vi").notNull(),
		titleEn: text("title_en").notNull(),
		issuingAuthorityVi: text("issuing_authority_vi").notNull(),
		issuingAuthorityEn: text("issuing_authority_en").notNull(),
		issuedOn: date("issued_on").notNull(),
		effectiveFrom: date("effective_from").notNull(),
		effectiveTo: date("effective_to"),
		officialUrl: text("official_url").notNull(),
		status: text("status").notNull().default("pending_review"),
		reviewNote: text("review_note"),
		reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
		reviewedBy: text("reviewed_by"),
		reviewDueAt: date("review_due_at"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"legal_references_url_check",
			sql`${table.officialUrl} ~ '^https://'`,
		),
		check(
			"legal_references_status_check",
			sql`${table.status} in ('pending_review', 'effective', 'partially_effective', 'expired', 'repealed')`,
		),
		check(
			"legal_references_effective_check",
			sql`${table.effectiveTo} is null or ${table.effectiveTo} >= ${table.effectiveFrom}`,
		),
	],
);

export const entryRequirements = marketEntry.table(
	"entry_requirements",
	{
		requirementId: uuid("requirement_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		legalReferenceId: uuid("legal_reference_id").notNull(),
		sector: text("sector").notNull(),
		geoId: uuid("geo_id").references(() => geoUnits.geoId),
		investorType: text("investor_type").notNull().default("foreign_investor"),
		channel: text("channel").notNull().default("both"),
		displayOrder: integer("display_order").notNull().default(0),
		titleVi: text("title_vi").notNull(),
		titleEn: text("title_en").notNull(),
		checklistItemVi: text("checklist_item_vi").notNull(),
		checklistItemEn: text("checklist_item_en").notNull(),
		reviewStatus: text("review_status").notNull().default("to_verify"),
		advisoryNoteVi: text("advisory_note_vi"),
		advisoryNoteEn: text("advisory_note_en"),
		reviewedBy: text("reviewed_by"),
		reviewDueAt: date("review_due_at"),
	},
	(table) => [
		foreignKey({
			name: "entry_requirements_legal_reference_fkey",
			columns: [table.legalReferenceId],
			foreignColumns: [legalReferences.legalReferenceId],
		}),
		index("entry_requirements_sector_geo_idx").on(table.sector, table.geoId),
		check(
			"entry_requirements_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
		check(
			"entry_requirements_channel_check",
			sql`${table.channel} in ('online', 'offline', 'both')`,
		),
		check(
			"entry_requirements_review_status_check",
			sql`${table.reviewStatus} in ('to_verify', 'needs_specialist_review', 'verified_by_counsel', 'retired')`,
		),
	],
);

export const siteVerificationEvidence = marketEntry.table(
	"site_verification_evidence",
	{
		evidenceId: uuid("evidence_id").defaultRandom().primaryKey(),
		parkId: text("park_id").notNull(),
		field: text("field").notNull(),
		value: jsonb("value").notNull(),
		sourceUrl: text("source_url").notNull(),
		verifiedOn: date("verified_on").notNull(),
		expiresOn: date("expires_on"),
		status: text("status").notNull().default("pending_review"),
		reviewer: text("reviewer"),
		reviewNote: text("review_note"),
		reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		unique("site_verification_evidence_key_unique").on(
			table.parkId,
			table.field,
		),
		index("site_verification_evidence_status_idx").on(
			table.status,
			table.expiresOn,
		),
		check(
			"site_verification_evidence_url_check",
			sql`${table.sourceUrl} ~ '^https://'`,
		),
		check(
			"site_verification_evidence_status_check",
			sql`${table.status} in ('unverified', 'pending_review', 'verified', 'expired')`,
		),
		check(
			"site_verification_evidence_dates_check",
			sql`${table.expiresOn} is null or ${table.expiresOn} >= ${table.verifiedOn}`,
		),
		check(
			"site_verification_evidence_field_check",
			sql`${table.field} in ('area', 'region', 'power', 'wastewater', 'sector', 'infrastructure')`,
		),
		check(
			"site_verification_evidence_note_check",
			sql`${table.reviewNote} is null or length(${table.reviewNote}) between 1 and 1000`,
		),
	],
);

export const siteVerificationAudit = marketEntry.table(
	"site_verification_audit",
	{
		eventId: uuid("event_id").defaultRandom().primaryKey(),
		evidenceId: uuid("evidence_id").notNull(),
		actor: text("actor").notNull(),
		action: text("action").notNull(),
		fromStatus: text("from_status"),
		toStatus: text("to_status"),
		note: text("note"),
		happenedAt: timestamp("happened_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		foreignKey({
			name: "site_verification_audit_evidence_fkey",
			columns: [table.evidenceId],
			foreignColumns: [siteVerificationEvidence.evidenceId],
		}),
		check(
			"site_verification_audit_action_check",
			sql`${table.action} in ('created', 'approved', 'rejected', 'revalidated', 'expired')`,
		),
		check(
			"site_verification_audit_note_check",
			sql`${table.note} is null or length(${table.note}) between 1 and 1000`,
		),
	],
);

export const legalReadinessAudit = marketEntry.table(
	"legal_readiness_audit",
	{
		eventId: uuid("event_id").defaultRandom().primaryKey(),
		entityType: text("entity_type").notNull(),
		entityId: uuid("entity_id").notNull(),
		actor: text("actor").notNull(),
		action: text("action").notNull(),
		fromStatus: text("from_status"),
		toStatus: text("to_status"),
		note: text("note").notNull(),
		happenedAt: timestamp("happened_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("legal_readiness_audit_entity_idx").on(
			table.entityType,
			table.entityId,
			table.happenedAt,
		),
		check(
			"legal_readiness_audit_entity_check",
			sql`${table.entityType} in ('reference', 'requirement')`,
		),
		check(
			"legal_readiness_audit_action_check",
			sql`${table.action} in ('reviewed', 'revalidated', 'retired')`,
		),
		check(
			"legal_readiness_audit_note_check",
			sql`length(${table.note}) between 10 and 1000`,
		),
	],
);

export const surveyStudies = marketEntry.table(
	"survey_studies",
	{
		studyId: uuid("study_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		sector: text("sector").notNull(),
		titleVi: text("title_vi").notNull(),
		titleEn: text("title_en").notNull(),
		segment: text("segment").notNull(),
		segmentProfile: jsonb("segment_profile").$type<SegmentProfile | null>(),
		method: text("method").notNull(),
		sampleSize: integer("sample_size").notNull(),
		periodStart: date("period_start").notNull(),
		periodEnd: date("period_end").notNull(),
		periodLabel: text("period_label").notNull(),
		sourceName: text("source_name").notNull(),
		sourceUrl: text("source_url"),
		isDemo: boolean("is_demo").notNull().default(false),
		publicationStatus: text("publication_status").notNull().default("draft"),
		verifiedAt: timestamp("verified_at", { withTimezone: true }),
		verifiedBy: text("verified_by"),
		verificationReference: text("verification_reference"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("survey_studies_sector_status_idx").on(
			table.sector,
			table.publicationStatus,
		),
		check(
			"survey_studies_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
		check("survey_studies_sample_size_check", sql`${table.sampleSize} >= 1`),
		check(
			"survey_studies_period_check",
			sql`${table.periodEnd} >= ${table.periodStart}`,
		),
		check(
			"survey_studies_source_url_check",
			sql`${table.sourceUrl} is null or ${table.sourceUrl} ~ '^https://'`,
		),
		check(
			"survey_studies_publication_status_check",
			sql`${table.publicationStatus} in ('draft', 'published', 'retired')`,
		),
		check(
			"survey_studies_verification_check",
			sql`(${table.verifiedAt} is null and ${table.verifiedBy} is null and ${table.verificationReference} is null)
				or (${table.verifiedAt} is not null and ${table.verifiedBy} is not null
					and ${table.verificationReference} is not null and not ${table.isDemo} and ${table.sourceUrl} is not null)`,
		),
	],
);

export const surveyQuestions = marketEntry.table(
	"survey_questions",
	{
		questionId: uuid("question_id").defaultRandom().primaryKey(),
		studyId: uuid("study_id")
			.notNull()
			.references(() => surveyStudies.studyId, { onDelete: "cascade" }),
		questionCode: text("question_code").notNull(),
		promptVi: text("prompt_vi").notNull(),
		promptEn: text("prompt_en").notNull(),
		responseType: text("response_type").notNull().default("single_choice"),
	},
	(table) => [
		unique("survey_questions_study_code_unique").on(
			table.studyId,
			table.questionCode,
		),
		check(
			"survey_questions_response_type_check",
			sql`${table.responseType} in ('single_choice', 'multi_choice', 'scale', 'numeric')`,
		),
	],
);

export const surveyAggregates = marketEntry.table(
	"survey_aggregates",
	{
		aggregateId: uuid("aggregate_id").defaultRandom().primaryKey(),
		studyId: uuid("study_id")
			.notNull()
			.references(() => surveyStudies.studyId, { onDelete: "cascade" }),
		questionId: uuid("question_id")
			.notNull()
			.references(() => surveyQuestions.questionId, { onDelete: "cascade" }),
		geoId: uuid("geo_id")
			.notNull()
			.references(() => geoUnits.geoId),
		sampleSize: integer("sample_size").notNull(),
		optionLabel: text("option_label").notNull(),
		valuePercent: numeric("value_percent"),
		valueNumeric: numeric("value_numeric"),
		unit: text("unit").notNull().default("%"),
		qualityStatus: text("quality_status").notNull().default("supported"),
	},
	(table) => [
		index("survey_aggregates_study_geo_idx").on(table.studyId, table.geoId),
		check("survey_aggregates_sample_size_check", sql`${table.sampleSize} >= 1`),
		check(
			"survey_aggregates_percent_check",
			sql`${table.valuePercent} is null or (${table.valuePercent} >= 0 and ${table.valuePercent} <= 100)`,
		),
		check(
			"survey_aggregates_quality_check",
			sql`${table.qualityStatus} in ('verified', 'supported', 'unavailable')`,
		),
	],
);

export const investmentIncentives = marketEntry.table(
	"investment_incentives",
	{
		incentiveId: uuid("incentive_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		legalReferenceId: uuid("legal_reference_id")
			.notNull()
			.references(() => legalReferences.legalReferenceId),
		sector: text("sector"),
		geoId: uuid("geo_id").references(() => geoUnits.geoId),
		zoneTier: text("zone_tier").notNull().default("standard"),
		incentiveType: text("incentive_type").notNull(),
		investorType: text("investor_type").notNull().default("foreign_investor"),
		displayOrder: integer("display_order").notNull().default(0),
		titleVi: text("title_vi").notNull(),
		titleEn: text("title_en").notNull(),
		headlineBenefitVi: text("headline_benefit_vi").notNull(),
		headlineBenefitEn: text("headline_benefit_en").notNull(),
		descriptionVi: text("description_vi").notNull(),
		descriptionEn: text("description_en").notNull(),
		eligibilityNoteVi: text("eligibility_note_vi").notNull(),
		eligibilityNoteEn: text("eligibility_note_en").notNull(),
		validFrom: date("valid_from").notNull(),
		validTo: date("valid_to"),
		status: text("status").notNull().default("published"),
	},
	(table) => [
		index("investment_incentives_sector_geo_idx").on(
			table.sector,
			table.geoId,
			table.status,
		),
		check(
			"investment_incentives_sector_check",
			sql`${table.sector} is null or ${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
		check(
			"investment_incentives_zone_tier_check",
			sql`${table.zoneTier} in ('special_difficult_area', 'difficult_area', 'economic_zone_hightech', 'industrial_park', 'sector_encouraged', 'standard')`,
		),
		check(
			"investment_incentives_type_check",
			sql`${table.incentiveType} in ('cit_rate_holiday', 'land_rent_exemption', 'import_duty_exemption', 'rd_accelerated_depreciation')`,
		),
		check(
			"investment_incentives_status_check",
			sql`${table.status} in ('draft', 'review', 'published', 'expired')`,
		),
		check(
			"investment_incentives_valid_dates_check",
			sql`${table.validTo} is null or ${table.validTo} >= ${table.validFrom}`,
		),
	],
);

export const investmentContacts = marketEntry.table(
	"investment_contacts",
	{
		contactId: uuid("contact_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		organizationVi: text("organization_vi").notNull(),
		organizationEn: text("organization_en").notNull(),
		departmentVi: text("department_vi").notNull(),
		departmentEn: text("department_en").notNull(),
		sector: text("sector"),
		geoId: uuid("geo_id").references(() => geoUnits.geoId),
		provinceCode: text("province_code"),
		publicEmail: text("public_email").notNull(),
		officialUrl: text("official_url").notNull(),
		routingPriority: integer("routing_priority").notNull().default(100),
		status: text("status").notNull().default("active"),
	},
	(table) => [
		index("investment_contacts_routing_idx").on(
			table.provinceCode,
			table.sector,
			table.routingPriority,
		),
		check(
			"investment_contacts_sector_check",
			sql`${table.sector} is null or ${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
		check(
			"investment_contacts_priority_check",
			sql`${table.routingPriority} > 0`,
		),
		check(
			"investment_contacts_url_check",
			sql`${table.officialUrl} ~ '^https://'`,
		),
		check(
			"investment_contacts_status_check",
			sql`${table.status} in ('active', 'inactive')`,
		),
	],
);

export const investmentOpportunities = marketEntry.table(
	"investment_opportunities",
	{
		opportunityId: uuid("opportunity_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		geoId: uuid("geo_id").references(() => geoUnits.geoId),
		provinceCode: text("province_code").notNull(),
		sector: text("sector").notNull(),
		opportunityType: text("opportunity_type").notNull(),
		titleVi: text("title_vi").notNull(),
		titleEn: text("title_en").notNull(),
		descriptionVi: text("description_vi").notNull(),
		descriptionEn: text("description_en").notNull(),
		totalAreaHa: numeric("total_area_ha"),
		availableAreaHa: numeric("available_area_ha"),
		occupancyPercent: numeric("occupancy_percent"),
		investmentMinUsdM: numeric("investment_min_usd_m"),
		investmentMaxUsdM: numeric("investment_max_usd_m"),
		powerCapacityMw: numeric("power_capacity_mw"),
		wastewaterM3Day: numeric("wastewater_m3_day"),
		readinessStatus: text("readiness_status").notNull().default("available"),
		legalStatus: text("legal_status").notNull().default("source_recorded"),
		officialUrl: text("official_url").notNull(),
		status: text("status").notNull().default("published"),
	},
	(table) => [
		index("investment_opportunities_prov_sector_idx").on(
			table.provinceCode,
			table.sector,
			table.status,
		),
		check(
			"investment_opportunities_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
		check(
			"investment_opportunities_type_check",
			sql`${table.opportunityType} in ('industrial_park', 'high_tech_park', 'logistics_hub', 'project')`,
		),
		check(
			"investment_opportunities_occupancy_check",
			sql`${table.occupancyPercent} is null or (${table.occupancyPercent} >= 0 and ${table.occupancyPercent} <= 100)`,
		),
		check(
			"investment_opportunities_readiness_check",
			sql`${table.readinessStatus} in ('early_stage', 'available', 'under_review', 'closed')`,
		),
		check(
			"investment_opportunities_legal_check",
			sql`${table.legalStatus} in ('not_reviewed', 'source_recorded', 'needs_check', 'verified_separately')`,
		),
		check(
			"investment_opportunities_status_check",
			sql`${table.status} in ('draft', 'review', 'published', 'expired', 'archived')`,
		),
		check(
			"investment_opportunities_url_check",
			sql`${table.officialUrl} ~ '^https://'`,
		),
	],
);

export const siteProjects = marketEntry.table(
	"site_projects",
	{
		projectId: uuid("project_id").defaultRandom().primaryKey(),
		name: text("name").notNull(),
		sector: text("sector").notNull(),
		criteria: jsonb("criteria").default(sql`'{}'::jsonb`).notNull(),
		ownerActor: text("owner_actor").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"site_projects_name_check",
			sql`char_length(${table.name}) between 2 and 160`,
		),
		check(
			"site_projects_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
	],
);

export const siteProjectMembers = marketEntry.table(
	"site_project_members",
	{
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		actor: text("actor").notNull(),
		role: text("role").notNull(),
		invitedBy: text("invited_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.projectId, table.actor] }),
		check(
			"site_project_members_role_check",
			sql`${table.role} in ('owner', 'editor', 'viewer')`,
		),
	],
);

export const siteProjectCandidates = marketEntry.table(
	"site_project_candidates",
	{
		candidateId: uuid("candidate_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		name: text("name").notNull(),
		address: text("address"),
		latitude: numeric("latitude", { precision: 9, scale: 6 }).notNull(),
		longitude: numeric("longitude", { precision: 9, scale: 6 }).notNull(),
		source: text("source").default("manual").notNull(),
		parcelId: uuid("parcel_id"),
		note: text("note"),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("site_project_candidates_project_idx").on(table.projectId),
		uniqueIndex("site_project_candidates_parcel_uq")
			.on(table.projectId, table.parcelId)
			.where(sql`${table.parcelId} is not null`),
		check(
			"site_project_candidates_name_check",
			sql`char_length(${table.name}) between 1 and 200`,
		),
		check(
			"site_project_candidates_lat_check",
			sql`${table.latitude} between 8 and 24`,
		),
		check(
			"site_project_candidates_lng_check",
			sql`${table.longitude} between 102 and 110`,
		),
		check(
			"site_project_candidates_source_check",
			sql`${table.source} in ('manual', 'csv', 'parcel')`,
		),
	],
);

export const siteProjectReferencePoints = marketEntry.table(
	"site_project_reference_points",
	{
		pointId: uuid("point_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		kind: text("kind").notNull(),
		name: text("name").notNull(),
		latitude: numeric("latitude", { precision: 9, scale: 6 }).notNull(),
		longitude: numeric("longitude", { precision: 9, scale: 6 }).notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("site_project_reference_points_project_idx").on(table.projectId),
		check(
			"site_project_reference_points_kind_check",
			sql`${table.kind} in ('own_store', 'competitor', 'point_of_sale')`,
		),
		check(
			"site_project_reference_points_lat_check",
			sql`${table.latitude} between 8 and 24`,
		),
		check(
			"site_project_reference_points_lng_check",
			sql`${table.longitude} between 102 and 110`,
		),
	],
);

export const siteProjectSnapshots = marketEntry.table(
	"site_project_snapshots",
	{
		snapshotId: uuid("snapshot_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		label: text("label").notNull(),
		payload: jsonb("payload").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"site_project_snapshots_label_check",
			sql`char_length(${table.label}) between 1 and 160`,
		),
	],
);

export const siteProjectSurveys = marketEntry.table(
	"site_project_surveys",
	{
		surveyId: uuid("survey_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		candidateId: uuid("candidate_id").references(
			() => siteProjectCandidates.candidateId,
			{ onDelete: "set null" },
		),
		scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
		note: text("note"),
		status: text("status").default("planned").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"site_project_surveys_status_check",
			sql`${table.status} in ('planned', 'done', 'cancelled')`,
		),
	],
);

export const portalOrganizations = marketEntry.table(
	"portal_organizations",
	{
		orgId: uuid("org_id").defaultRandom().primaryKey(),
		name: text("name").notNull(),
		kind: text("kind").notNull(),
		emailDomains: text("email_domains")
			.array()
			.default(sql`'{}'::text[]`)
			.notNull(),
		provinceCode: text("province_code"),
		status: text("status").default("active").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"portal_organizations_name_check",
			sql`char_length(${table.name}) between 2 and 200`,
		),
		check(
			"portal_organizations_kind_check",
			sql`${table.kind} in ('investor', 'advisor', 'park_developer', 'ipa')`,
		),
		check(
			"portal_organizations_status_check",
			sql`${table.status} in ('active', 'suspended')`,
		),
		check(
			"portal_organizations_province_check",
			sql`${table.provinceCode} is null or ${table.provinceCode} ~ '^\\d{2}$'`,
		),
		check(
			"portal_organizations_ipa_province_check",
			sql`${table.kind} <> 'ipa' or ${table.provinceCode} is not null`,
		),
	],
);

export const portalUsers = marketEntry.table(
	"portal_users",
	{
		userId: uuid("user_id").defaultRandom().primaryKey(),
		email: text("email").notNull().unique(),
		orgId: uuid("org_id").references(() => portalOrganizations.orgId, {
			onDelete: "set null",
		}),
		displayName: text("display_name"),
		invitedBy: text("invited_by"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
		disabledAt: timestamp("disabled_at", { withTimezone: true }),
	},
	(table) => [
		check(
			"portal_users_email_check",
			sql`${table.email} = lower(${table.email}) and ${table.email} ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`,
		),
	],
);

export const portalLoginTokens = marketEntry.table(
	"portal_login_tokens",
	{
		tokenHash: text("token_hash").primaryKey(),
		email: text("email").notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		usedAt: timestamp("used_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("portal_login_tokens_email_idx").on(table.email, table.createdAt),
		check(
			"portal_login_tokens_hash_check",
			sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`,
		),
	],
);

export const portalSessions = marketEntry.table(
	"portal_sessions",
	{
		sessionHash: text("session_hash").primaryKey(),
		userId: uuid("user_id")
			.notNull()
			.references(() => portalUsers.userId, { onDelete: "cascade" }),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("portal_sessions_user_idx").on(table.userId),
		check(
			"portal_sessions_hash_check",
			sql`${table.sessionHash} ~ '^[0-9a-f]{64}$'`,
		),
	],
);

export const industrialParks = marketEntry.table(
	"industrial_parks",
	{
		parkId: uuid("park_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		name: text("name").notNull(),
		provinceCode: text("province_code").notNull(),
		partnerName: text("partner_name").notNull(),
		partnerUrl: text("partner_url").notNull(),
		isDemo: boolean("is_demo").default(true).notNull(),
		provenance: jsonb("provenance"),
		boundary: geometry("boundary").notNull(),
		powerCapacityMva: numeric("power_capacity_mva"),
		waterSupplyM3Day: numeric("water_supply_m3_day"),
		wastewaterCapacityM3Day: numeric("wastewater_capacity_m3_day"),
		specsConfirmedAt: date("specs_confirmed_at"),
		partnerOrgId: uuid("partner_org_id").references(
			() => portalOrganizations.orgId,
			{ onDelete: "set null" },
		),
	},
	(table) => [
		index("industrial_parks_boundary_gist_idx").using("gist", table.boundary),
		check(
			"industrial_parks_partner_url_check",
			sql`${table.partnerUrl} ~ '^https://'`,
		),
		check(
			"industrial_parks_boundary_valid_check",
			sql`ST_IsValid(${table.boundary})`,
		),
		check(
			"industrial_parks_boundary_srid_check",
			sql`ST_SRID(${table.boundary}) = 4326`,
		),
		check(
			"industrial_parks_specs_check",
			sql`coalesce(${table.powerCapacityMva}, 0) >= 0 and coalesce(${table.waterSupplyM3Day}, 0) >= 0 and coalesce(${table.wastewaterCapacityM3Day}, 0) >= 0`,
		),
	],
);

export const industrialParcels = marketEntry.table(
	"industrial_parcels",
	{
		parcelId: uuid("parcel_id").defaultRandom().primaryKey(),
		parkId: uuid("park_id")
			.notNull()
			.references(() => industrialParks.parkId, { onDelete: "cascade" }),
		code: text("code").notNull(),
		kind: text("kind").notNull(),
		areaM2: numeric("area_m2").notNull(),
		leaseStatus: text("lease_status").notNull(),
		expectedHandover: date("expected_handover"),
		confirmedAt: date("confirmed_at").notNull(),
		isDemo: boolean("is_demo").default(true).notNull(),
		boundary: geometry("boundary").notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		unique("industrial_parcels_park_code_uq").on(table.parkId, table.code),
		index("industrial_parcels_boundary_gist_idx").using("gist", table.boundary),
		check(
			"industrial_parcels_kind_check",
			sql`${table.kind} in ('land', 'factory', 'warehouse')`,
		),
		check("industrial_parcels_area_m2_check", sql`${table.areaM2} > 0`),
		check(
			"industrial_parcels_lease_status_check",
			sql`${table.leaseStatus} in ('available', 'reserved', 'leased', 'unknown')`,
		),
		check(
			"industrial_parcels_boundary_valid_check",
			sql`ST_IsValid(${table.boundary})`,
		),
		check(
			"industrial_parcels_boundary_srid_check",
			sql`ST_SRID(${table.boundary}) = 4326`,
		),
	],
);

export const industrialParcelEvents = marketEntry.table(
	"industrial_parcel_events",
	{
		eventId: uuid("event_id").defaultRandom().primaryKey(),
		parcelId: uuid("parcel_id")
			.notNull()
			.references(() => industrialParcels.parcelId, { onDelete: "cascade" }),
		field: text("field").notNull(),
		oldValue: text("old_value"),
		newValue: text("new_value"),
		changedAt: timestamp("changed_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("industrial_parcel_events_changed_at_idx").on(table.changedAt),
	],
);

export const projectRfis = marketEntry.table(
	"project_rfis",
	{
		rfiId: uuid("rfi_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		title: text("title").notNull(),
		questions: jsonb("questions").notNull(),
		status: text("status").default("draft").notNull(),
		dueDate: date("due_date"),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("project_rfis_project_idx").on(table.projectId),
		check(
			"project_rfis_title_check",
			sql`char_length(${table.title}) between 3 and 200`,
		),
		check(
			"project_rfis_questions_check",
			sql`jsonb_typeof(${table.questions}) = 'array'`,
		),
		check(
			"project_rfis_status_check",
			sql`${table.status} in ('draft', 'sent', 'closed')`,
		),
	],
);

export const projectRfiRecipients = marketEntry.table(
	"project_rfi_recipients",
	{
		recipientId: uuid("recipient_id").defaultRandom().primaryKey(),
		rfiId: uuid("rfi_id")
			.notNull()
			.references(() => projectRfis.rfiId, { onDelete: "cascade" }),
		candidateId: uuid("candidate_id")
			.notNull()
			.references(() => siteProjectCandidates.candidateId, {
				onDelete: "cascade",
			}),
		contactLabel: text("contact_label").notNull(),
		tokenHash: text("token_hash").notNull().unique(),
		status: text("status").default("pending").notNull(),
		respondedAt: timestamp("responded_at", { withTimezone: true }),
	},
	(table) => [
		unique("project_rfi_recipients_rfi_candidate_uq").on(
			table.rfiId,
			table.candidateId,
		),
		index("project_rfi_recipients_rfi_idx").on(table.rfiId),
		check(
			"project_rfi_recipients_token_hash_check",
			sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`,
		),
		check(
			"project_rfi_recipients_status_check",
			sql`${table.status} in ('pending', 'responded', 'declined')`,
		),
	],
);

export const projectRfiAnswers = marketEntry.table(
	"project_rfi_answers",
	{
		recipientId: uuid("recipient_id")
			.notNull()
			.references(() => projectRfiRecipients.recipientId, {
				onDelete: "cascade",
			}),
		questionId: text("question_id").notNull(),
		value: text("value").notNull(),
	},
	(table) => [primaryKey({ columns: [table.recipientId, table.questionId] })],
);

export const projectSavedSearches = marketEntry.table(
	"project_saved_searches",
	{
		searchId: uuid("search_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		label: text("label").notNull(),
		criteria: jsonb("criteria").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		lastEvaluatedAt: timestamp("last_evaluated_at", { withTimezone: true }),
	},
	(table) => [
		check(
			"project_saved_searches_label_check",
			sql`char_length(${table.label}) between 1 and 120`,
		),
		check(
			"project_saved_searches_criteria_check",
			sql`jsonb_typeof(${table.criteria}) = 'object'`,
		),
	],
);

export const projectNotifications = marketEntry.table(
	"project_notifications",
	{
		notificationId: uuid("notification_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		kind: text("kind").notNull(),
		title: text("title").notNull(),
		body: text("body").notNull(),
		refId: text("ref_id"),
		dedupeKey: text("dedupe_key").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		readAt: timestamp("read_at", { withTimezone: true }),
	},
	(table) => [
		unique("project_notifications_project_dedupe_key").on(
			table.projectId,
			table.dedupeKey,
		),
		index("project_notifications_project_created_idx").on(
			table.projectId,
			table.createdAt,
		),
		check(
			"project_notifications_kind_check",
			sql`${table.kind} in ('new_matching_parcel', 'lease_status_changed', 'data_release')`,
		),
	],
);

export const projectEmailPreferences = marketEntry.table(
	"project_email_preferences",
	{
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		userId: uuid("user_id")
			.notNull()
			.references(() => portalUsers.userId, { onDelete: "cascade" }),
		enabledAt: timestamp("enabled_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [primaryKey({ columns: [table.projectId, table.userId] })],
);

export const projectEmailDeliveries = marketEntry.table(
	"project_email_deliveries",
	{
		notificationId: uuid("notification_id")
			.notNull()
			.references(() => projectNotifications.notificationId, {
				onDelete: "cascade",
			}),
		userId: uuid("user_id")
			.notNull()
			.references(() => portalUsers.userId, { onDelete: "cascade" }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		status: text("status").default("pending").notNull(),
		attempts: integer("attempts").default(0).notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.notificationId, table.userId] }),
		index("project_email_deliveries_pending_idx")
			.on(table.nextAttemptAt)
			.where(sql`${table.status} = 'pending'`),
		check(
			"project_email_deliveries_status_check",
			sql`${table.status} in ('pending', 'sent', 'failed', 'skipped')`,
		),
		check(
			"project_email_deliveries_attempts_check",
			sql`${table.attempts} between 0 and 5`,
		),
	],
);

export const floodSources = marketEntry.table(
	"flood_sources",
	{
		sourceId: uuid("source_id").defaultRandom().primaryKey(),
		code: text("code").notNull().unique(),
		name: text("name").notNull(),
		provider: text("provider").notNull(),
		url: text("url").notNull(),
		returnPeriod: text("return_period").notNull(),
		periodLabel: text("period_label").notNull(),
		resolutionM: numeric("resolution_m").notNull(),
		provenance: jsonb("provenance").$type<{
			license: string;
			reviewedBy: string;
			reviewedOn: string;
			approvalRef: string;
		}>(),
		isDemo: boolean("is_demo").default(true).notNull(),
		coverage: geometry("coverage").notNull(),
	},
	(table) => [
		index("flood_sources_coverage_gist").using("gist", table.coverage),
		check("flood_sources_url_check", sql`${table.url} ~ '^https://'`),
		check("flood_sources_resolution_check", sql`${table.resolutionM} > 0`),
		check(
			"flood_sources_coverage_valid_check",
			sql`ST_IsValid(${table.coverage}) and ST_SRID(${table.coverage}) = 4326`,
		),
	],
);

export const floodHazardZones = marketEntry.table(
	"flood_hazard_zones",
	{
		zoneId: uuid("zone_id").defaultRandom().primaryKey(),
		sourceId: uuid("source_id")
			.notNull()
			.references(() => floodSources.sourceId, { onDelete: "cascade" }),
		depthClass: text("depth_class").notNull(),
		geom: geometry("geom").notNull(),
	},
	(table) => [
		index("flood_hazard_zones_geom_gist").using("gist", table.geom),
		check(
			"flood_hazard_zones_depth_class_check",
			sql`${table.depthClass} in ('low', 'medium', 'high', 'very_high')`,
		),
		check(
			"flood_hazard_zones_geom_valid_check",
			sql`ST_IsValid(${table.geom}) and ST_SRID(${table.geom}) = 4326`,
		),
	],
);

export const fxReferenceRates = marketEntry.table(
	"fx_reference_rates",
	{
		rateType: text("rate_type").notNull(),
		currency: text("currency").notNull(),
		vndPerUnit: numeric("vnd_per_unit", { precision: 18, scale: 6 }).notNull(),
		validFrom: date("valid_from").notNull(),
		validTo: date("valid_to").notNull(),
		documentNo: text("document_no"),
		sourceCode: text("source_code").default("SBV").notNull(),
		sourceUrl: text("source_url").notNull(),
		retrievedAt: timestamp("retrieved_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.rateType, table.currency, table.validFrom] }),
		index("fx_reference_rates_currency_period_idx").on(
			table.currency,
			table.validFrom,
			table.validTo,
		),
		check(
			"fx_reference_rates_type_check",
			sql`${table.rateType} in ('sbv_central', 'sbv_tax_cross')`,
		),
		check(
			"fx_reference_rates_currency_check",
			sql`${table.currency} ~ '^[A-Z]{3}$'`,
		),
		check("fx_reference_rates_value_check", sql`${table.vndPerUnit} > 0`),
		check(
			"fx_reference_rates_dates_check",
			sql`${table.validTo} >= ${table.validFrom}`,
		),
		check(
			"fx_reference_rates_url_check",
			sql`${table.sourceUrl} ~ '^https://'`,
		),
	],
);

export const projectMemoShares = marketEntry.table(
	"project_memo_shares",
	{
		shareId: uuid("share_id").defaultRandom().primaryKey(),
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		label: text("label").notNull(),
		tokenHash: text("token_hash").notNull().unique(),
		passwordSalt: text("password_salt").notNull(),
		passwordHash: text("password_hash").notNull(),
		payload: jsonb("payload").notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		revokedAt: timestamp("revoked_at", { withTimezone: true }),
		failedAttempts: integer("failed_attempts").default(0).notNull(),
		lockedUntil: timestamp("locked_until", { withTimezone: true }),
		viewCount: integer("view_count").default(0).notNull(),
	},
	(table) => [
		index("project_memo_shares_project_idx").on(
			table.projectId,
			table.createdAt,
		),
		check(
			"project_memo_shares_token_hash_check",
			sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`,
		),
		check(
			"project_memo_shares_label_check",
			sql`char_length(${table.label}) between 1 and 160`,
		),
		check(
			"project_memo_shares_payload_check",
			sql`jsonb_typeof(${table.payload}) = 'object'`,
		),
		check(
			"project_memo_shares_expiry_check",
			sql`${table.expiresAt} > ${table.createdAt} and ${table.expiresAt} <= ${table.createdAt} + interval '31 days'`,
		),
	],
);

export const projectMemoSessions = marketEntry.table(
	"project_memo_sessions",
	{
		sessionHash: text("session_hash").primaryKey(),
		shareId: uuid("share_id")
			.notNull()
			.references(() => projectMemoShares.shareId, { onDelete: "cascade" }),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
	},
	(table) => [
		index("project_memo_sessions_share_idx").on(table.shareId),
		check(
			"project_memo_sessions_hash_check",
			sql`${table.sessionHash} ~ '^[0-9a-f]{64}$'`,
		),
	],
);

export const partnerParkAccess = marketEntry.table(
	"partner_park_access",
	{
		orgId: uuid("org_id")
			.notNull()
			.references(() => portalOrganizations.orgId, { onDelete: "cascade" }),
		parkId: uuid("park_id")
			.notNull()
			.references(() => industrialParks.parkId, { onDelete: "cascade" }),
		grantedBy: text("granted_by").notNull(),
		grantedAt: timestamp("granted_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [primaryKey({ columns: [table.orgId, table.parkId] })],
);

export const partnerSubmissions = marketEntry.table(
	"partner_submissions",
	{
		submissionId: uuid("submission_id").defaultRandom().primaryKey(),
		orgId: uuid("org_id")
			.notNull()
			.references(() => portalOrganizations.orgId, { onDelete: "cascade" }),
		parkCode: text("park_code").notNull(),
		payload: jsonb("payload").notNull(),
		status: text("status").default("pending").notNull(),
		submittedBy: uuid("submitted_by")
			.notNull()
			.references(() => portalUsers.userId),
		submittedAt: timestamp("submitted_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		firstReviewer: text("first_reviewer"),
		firstReviewedAt: timestamp("first_reviewed_at", { withTimezone: true }),
		finalReviewer: text("final_reviewer"),
		finalReviewedAt: timestamp("final_reviewed_at", { withTimezone: true }),
		reviewNote: text("review_note"),
	},
	(table) => [
		index("partner_submissions_status_idx").on(table.status, table.submittedAt),
		check(
			"partner_submissions_status_check",
			sql`${table.status} in ('pending', 'reviewed', 'approved', 'rejected')`,
		),
		check(
			"partner_submissions_payload_check",
			sql`jsonb_typeof(${table.payload}) = 'object'`,
		),
		check(
			"partner_submissions_four_eyes_check",
			sql`${table.finalReviewer} is null or ${table.finalReviewer} <> ${table.firstReviewer}`,
		),
		check(
			"partner_submissions_order_check",
			sql`${table.status} not in ('reviewed', 'approved') or ${table.firstReviewer} is not null`,
		),
		check(
			"partner_submissions_approved_check",
			sql`${table.status} <> 'approved' or ${table.finalReviewer} is not null`,
		),
	],
);

export const siteSurveyChecklists = marketEntry.table(
	"site_survey_checklists",
	{
		surveyId: uuid("survey_id")
			.primaryKey()
			.references(() => siteProjectSurveys.surveyId, { onDelete: "cascade" }),
		items: jsonb("items").notNull(),
		updatedBy: text("updated_by").notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"site_survey_checklists_items_check",
			sql`jsonb_typeof(${table.items}) = 'object'`,
		),
	],
);

export const siteSurveyPhotos = marketEntry.table(
	"site_survey_photos",
	{
		photoId: uuid("photo_id").primaryKey(),
		surveyId: uuid("survey_id")
			.notNull()
			.references(() => siteProjectSurveys.surveyId, { onDelete: "cascade" }),
		takenAt: timestamp("taken_at", { withTimezone: true }).notNull(),
		latitude: numeric("latitude", { precision: 9, scale: 6 }),
		longitude: numeric("longitude", { precision: 9, scale: 6 }),
		accuracyM: numeric("accuracy_m"),
		caption: text("caption"),
		mime: text("mime").notNull(),
		bytes: bytea("bytes").notNull(),
		sha256: text("sha256").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("site_survey_photos_survey_idx").on(table.surveyId, table.takenAt),
		check(
			"site_survey_photos_mime_check",
			sql`${table.mime} in ('image/jpeg', 'image/webp')`,
		),
		check(
			"site_survey_photos_size_check",
			sql`octet_length(${table.bytes}) between 1 and 3145728`,
		),
		check(
			"site_survey_photos_coords_check",
			sql`(${table.latitude} is null) = (${table.longitude} is null)`,
		),
	],
);

export const projectInquiries = marketEntry.table(
	"project_inquiries",
	{
		projectId: uuid("project_id")
			.notNull()
			.references(() => siteProjects.projectId, { onDelete: "cascade" }),
		inquiryId: uuid("inquiry_id")
			.notNull()
			.references(() => investorInquiries.inquiryId, { onDelete: "cascade" }),
		referenceCode: text("reference_code").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [primaryKey({ columns: [table.projectId, table.inquiryId] })],
);

export const aiDrafts = marketEntry.table(
	"ai_drafts",
	{
		draftId: uuid("draft_id").defaultRandom().primaryKey(),
		kind: text("kind").notNull(),
		subject: text("subject").notNull(),
		sourceName: text("source_name").notNull(),
		sourceSha256: text("source_sha256"),
		payload: jsonb("payload").notNull(),
		model: text("model").notNull(),
		status: text("status").default("draft").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		confirmedBy: text("confirmed_by"),
		confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
		appliedBy: text("applied_by"),
		appliedAt: timestamp("applied_at", { withTimezone: true }),
	},
	(table) => [
		index("ai_drafts_kind_subject_idx").on(
			table.kind,
			table.subject,
			table.createdAt,
		),
		check(
			"ai_drafts_kind_check",
			sql`${table.kind} in ('park_specs', 'legal_requirement', 'rfi_comparison')`,
		),
		check(
			"ai_drafts_status_check",
			sql`${table.status} in ('draft', 'confirmed', 'applied', 'discarded')`,
		),
		check(
			"ai_drafts_payload_check",
			sql`jsonb_typeof(${table.payload}) = 'object'`,
		),
		check(
			"ai_drafts_confirm_check",
			sql`${table.status} not in ('confirmed', 'applied') or ${table.confirmedBy} is not null`,
		),
		check(
			"ai_drafts_four_eyes_check",
			sql`${table.appliedBy} is null or ${table.appliedBy} <> ${table.confirmedBy}`,
		),
	],
);

export const partnerApiClients = marketEntry.table(
	"partner_api_clients",
	{
		clientId: uuid("client_id").defaultRandom().primaryKey(),
		orgId: uuid("org_id").references(() => portalOrganizations.orgId, {
			onDelete: "set null",
		}),
		name: text("name").notNull(),
		keyPrefix: text("key_prefix").notNull(),
		keyHash: text("key_hash").notNull().unique(),
		scopes: text("scopes").array().notNull(),
		allowedOrigins: text("allowed_origins")
			.array()
			.default(sql`'{}'::text[]`)
			.notNull(),
		rateLimitPerMin: integer("rate_limit_per_min").default(120).notNull(),
		status: text("status").default("active").notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }),
		revokedAt: timestamp("revoked_at", { withTimezone: true }),
		lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
	},
	(table) => [
		index("partner_api_clients_status_idx").on(table.status, table.createdAt),
		check(
			"partner_api_clients_name_check",
			sql`char_length(${table.name}) between 2 and 160`,
		),
		check(
			"partner_api_clients_key_prefix_check",
			sql`char_length(${table.keyPrefix}) between 8 and 24`,
		),
		check(
			"partner_api_clients_key_hash_check",
			sql`${table.keyHash} ~ '^[0-9a-f]{64}$'`,
		),
		check(
			"partner_api_clients_scopes_check",
			sql`cardinality(${table.scopes}) >= 1 and ${table.scopes} <@ ARRAY['map:read', 'geographies:read', 'parcels:read', 'flood:read', 'widget:embed']::text[]`,
		),
		check(
			"partner_api_clients_rate_check",
			sql`${table.rateLimitPerMin} between 10 and 2000`,
		),
		check(
			"partner_api_clients_status_check",
			sql`${table.status} in ('active', 'revoked')`,
		),
	],
);

export const partnerApiQuotas = marketEntry.table(
	"partner_api_quotas",
	{
		clientId: uuid("client_id")
			.notNull()
			.references(() => partnerApiClients.clientId, { onDelete: "cascade" }),
		windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
		requests: integer("requests").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.clientId, table.windowStart] }),
		index("partner_api_quotas_window_idx").on(table.windowStart),
		check("partner_api_quotas_requests_check", sql`${table.requests} >= 0`),
	],
);

export const revokedOperatorSessions = marketEntry.table(
	"revoked_operator_sessions",
	{
		jti: uuid("jti").primaryKey(),
		actor: text("actor").notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		revokedAt: timestamp("revoked_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [index("revoked_operator_sessions_exp_idx").on(table.expiresAt)],
);

export const marketActors = marketEntry.table(
	"market_actors",
	{
		actorId: uuid("actor_id").defaultRandom().primaryKey(),
		geoId: uuid("geo_id")
			.notNull()
			.references(() => geoUnits.geoId),
		sector: text("sector").notNull(),
		actorKind: text("actor_kind").notNull(),
		name: text("name").notNull(),
		address: text("address"),
		latitude: doublePrecision("latitude"),
		longitude: doublePrecision("longitude"),
		channelPresence: text("channel_presence").notNull().default("unknown"),
		sourceName: text("source_name").notNull(),
		sourceUrl: text("source_url").notNull(),
		sourceLicense: text("source_license").notNull(),
		licenseVerified: boolean("license_verified").notNull().default(false),
		isDemo: boolean("is_demo").notNull().default(false),
		verificationStatus: text("verification_status").notNull().default("draft"),
		createdBy: text("created_by").notNull(),
		verifiedBy: text("verified_by"),
		verifiedAt: timestamp("verified_at", { withTimezone: true }),
		reviewNote: text("review_note"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("market_actors_geo_sector_status_idx").on(
			table.geoId,
			table.sector,
			table.verificationStatus,
		),
		index("market_actors_status_created_idx").on(
			table.verificationStatus,
			table.createdAt,
		),
		check(
			"market_actors_sector_check",
			sql`${table.sector} in ('retail', 'manufacturing', 'logistics', 'enterprise', 'data_center', 'semiconductor', 'agritech_coldchain')`,
		),
		check(
			"market_actors_kind_check",
			sql`${table.actorKind} in ('competitor', 'distributor', 'supplier', 'retail_chain', 'service_provider')`,
		),
		check(
			"market_actors_channel_check",
			sql`${table.channelPresence} in ('offline', 'online', 'omnichannel', 'b2b_direct', 'unknown')`,
		),
		check(
			"market_actors_lat_check",
			sql`${table.latitude} is null or (${table.latitude} >= 8 and ${table.latitude} <= 24)`,
		),
		check(
			"market_actors_lon_check",
			sql`${table.longitude} is null or (${table.longitude} >= 102 and ${table.longitude} <= 110)`,
		),
		check(
			"market_actors_coords_pair_check",
			sql`(${table.latitude} is null and ${table.longitude} is null) or (${table.latitude} is not null and ${table.longitude} is not null)`,
		),
		check("market_actors_url_check", sql`${table.sourceUrl} ~ '^https://'`),
		check(
			"market_actors_status_check",
			sql`${table.verificationStatus} in ('draft', 'verified', 'rejected', 'retired')`,
		),
		check(
			"market_actors_verified_four_eyes_check",
			sql`${table.verificationStatus} <> 'verified' or (${table.verifiedBy} is not null and ${table.verifiedBy} <> ${table.createdBy} and ${table.licenseVerified} = true and ${table.isDemo} = false)`,
		),
	],
);
