-- Idempotent least-privilege grants for runtime and retention database roles.
-- Execute as the schema owner / DBA after applying database migrations.
-- Does not use ALTER DEFAULT PRIVILEGES; re-run this script when adding tables.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ecom_runtime') then
    create role ecom_runtime nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'ecom_retention') then
    create role ecom_retention nologin;
  end if;
end
$$;

revoke all on schema market_entry from public;
grant usage on schema market_entry to ecom_runtime, ecom_retention;

-- Reset existing privileges so repeated runs remove any stale grants.
revoke all on all tables in schema market_entry from public, ecom_runtime, ecom_retention;
revoke all on all sequences in schema market_entry from public, ecom_runtime, ecom_retention;
revoke all on function market_entry.protect_inquiry_snapshot_filters(jsonb) from public, ecom_runtime, ecom_retention;

-- Private HMAC key table remains inaccessible to all non-owner roles.
revoke all on market_entry.inquiry_snapshot_privacy_key from public, ecom_runtime, ecom_retention;

-- Read-only catalog, geography, legal readiness, survey, and release metadata for ecom_runtime.
grant select on
  market_entry.source_registry,
  market_entry.geo_boundaries,
  market_entry.infrastructure_pois,
  market_entry.indicator_definitions,
  market_entry.observations,
  market_entry.legal_references,
  market_entry.entry_requirements,
  market_entry.survey_studies,
  market_entry.survey_questions,
  market_entry.survey_aggregates,
  market_entry.release_batches,
  market_entry.release_members,
  market_entry.inquiry_retention_runs,
  market_entry.investment_incentives,
  market_entry.investment_contacts,
  market_entry.investment_opportunities
to ecom_runtime;

-- Runtime writable tables used by web routes, release workflow, and mail worker.
grant select, insert, update on
  market_entry.api_quotas,
  market_entry.investor_inquiries,
  market_entry.inquiry_notifications
to ecom_runtime;

-- Survey stewards can create/review studies and replace questions/aggregates, but cannot delete studies.
grant insert, update on market_entry.survey_studies to ecom_runtime;
grant insert, delete on market_entry.survey_questions to ecom_runtime;
grant insert, update, delete on market_entry.survey_aggregates to ecom_runtime;

-- Legal readiness curation, persisted API observability, and field site verification.
grant update on market_entry.legal_references, market_entry.entry_requirements to ecom_runtime;
grant select, insert, update on market_entry.api_observability_buckets, market_entry.site_verification_evidence to ecom_runtime;

-- Multi-sector market actors (competitors, distributors, suppliers, retail chains, service providers).
grant select, insert, update on market_entry.market_actors to ecom_runtime;

grant select, insert, update, delete on
  market_entry.api_client_quotas
to ecom_runtime;

grant select, update on
  market_entry.dataset_versions,
  market_entry.geography_versions,
  market_entry.geo_units
to ecom_runtime;

grant select, insert on
  market_entry.inquiry_report_snapshots
to ecom_runtime;

-- Legacy investment-project data remains available to the existing decision workflow.
grant select, insert on market_entry.decision_scenario_snapshots to ecom_runtime;
grant select, insert, update on
  market_entry.investment_projects,
  market_entry.investment_project_access
to ecom_runtime;

-- Append-only audit tables for ecom_runtime (no DELETE; inquiry_audit allows column-level note redaction for DSAR erasure).
grant select, insert on
  market_entry.release_audit,
  market_entry.inquiry_report_snapshot_audit,
  market_entry.inquiry_access_audit,
  market_entry.inquiry_audit,
  market_entry.site_verification_audit,
  market_entry.legal_readiness_audit
to ecom_runtime;

grant update (note) on market_entry.inquiry_audit to ecom_runtime;

-- Site-selection suite (projects, parcels, RFI, monitoring, flood). Project-scoped writes are gated in the app by membership.
grant select, insert, update, delete on
  market_entry.site_projects,
  market_entry.site_project_members,
  market_entry.site_project_candidates,
  market_entry.site_project_reference_points,
  market_entry.site_project_snapshots,
  market_entry.site_project_surveys,
  market_entry.project_rfis,
  market_entry.project_rfi_recipients,
  market_entry.project_rfi_answers,
  market_entry.project_saved_searches,
  market_entry.project_notifications,
  market_entry.project_email_preferences,
  market_entry.project_email_deliveries,
  market_entry.project_memo_shares,
  market_entry.project_memo_sessions,
  market_entry.project_inquiries,
  market_entry.portal_organizations,
  market_entry.portal_users,
  market_entry.portal_login_tokens,
  market_entry.portal_sessions,
  market_entry.partner_park_access,
  market_entry.partner_submissions,
  market_entry.site_survey_checklists,
  market_entry.site_survey_photos,
  market_entry.ai_drafts,
  market_entry.partner_api_quotas,
  market_entry.revoked_operator_sessions
to ecom_runtime;

grant select, insert, update on
  market_entry.partner_api_clients
to ecom_runtime;

-- Partner/pilot reference data is loaded by seed scripts as owner; runtime only reads it.
grant select on
  market_entry.industrial_parks,
  market_entry.industrial_parcels,
  market_entry.industrial_parcel_events,
  market_entry.flood_sources,
  market_entry.flood_hazard_zones,
  market_entry.fx_reference_rates
to ecom_runtime;

-- Approved partner submissions are applied by the web runtime after four-eyes review.
grant insert, update on market_entry.industrial_parks, market_entry.industrial_parcels to ecom_runtime;
grant insert on market_entry.industrial_parcel_events to ecom_runtime;

-- Snapshot filter protection helper (SECURITY DEFINER reads inquiry_snapshot_privacy_key).
grant execute on function market_entry.protect_inquiry_snapshot_filters(jsonb) to ecom_runtime;

-- Grant sequence usage if any sequences exist in market_entry.
grant usage on all sequences in schema market_entry to ecom_runtime;

-- Retention worker role: only the exact privileges required by cleanupExpiredInquiries,
-- cleanupExpiredInquiryReportSnapshots (LOCK TABLE IN SHARE ROW EXCLUSIVE MODE via SELECT/DELETE),
-- expired revoked session / partner quota cleanup, and inquiry_retention_runs tracking.
grant select, update on
  market_entry.investor_inquiries
to ecom_retention;

grant select on market_entry.inquiry_notifications to ecom_retention;
grant update (status, last_error) on market_entry.inquiry_notifications to ecom_retention;

grant select, insert on market_entry.inquiry_audit to ecom_retention;
grant update (note) on market_entry.inquiry_audit to ecom_retention;

grant select, delete on market_entry.inquiry_report_snapshots to ecom_retention;
grant select, delete on market_entry.inquiry_report_snapshot_audit to ecom_retention;
grant select, insert, update on market_entry.inquiry_retention_runs to ecom_retention;
grant select, delete on
  market_entry.revoked_operator_sessions,
  market_entry.partner_api_quotas,
  market_entry.api_observability_buckets
to ecom_retention;
