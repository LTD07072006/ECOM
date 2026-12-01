# Site-selection suite — shared contract (8 features, 20 workers)

Every worker reads this file first. It fixes file ownership, table schemas and
function signatures so parallel workers can code against each other without
seeing each other's files. **Do not change a signature listed here.** If you
need more, add extra exports in your own files.

## Project conventions (existing codebase)

- Stack: Next.js 15 App Router, React 19, TypeScript strict, Bun (`bun test`),
  Biome (tabs, double quotes), zod 4, `postgres` (porsager) via
  `databasePool()` from `src/db/pool.ts`. PostGIS is installed. Tables live in
  schema `market_entry`. Repositories use raw tagged SQL (see
  `src/features/map/proximity-repository.ts`), **not** drizzle table objects.
- API routes: copy the pattern of `src/app/api/internal/surveys/route.ts`:
  `export const dynamic = "force-dynamic"`, wrap in
  `observeApi("internal", request, async () => {...}, true)`, read bodies with
  `readBoundedJson(request, maxBytes)` from `src/lib/http.ts`, respond with
  `json(...)` / `error(message, status)`, validate with zod.
- Auth: operators (roles `reviewer` | `steward`) via `releaseIdentity(request)`
  in `src/features/releases/authorization.ts`. Project-scoped routes MUST call
  `requireProjectAccess(request, projectId, "view" | "edit" | "own")` from
  `src/features/projects/access.ts` and return `error(a.message, a.status)` when
  `!a.ok`. Validate every `projectId`/uuid path param with `z.string().uuid()`
  first (400 if invalid).
- UI: client components (`"use client"`), plain CSS classes already used in the
  app (`decision-page`, `panel`, buttons). **Do not edit
  `src/lib/i18n/en.ts` / `vi.ts`.** Put UI strings in a local object in your
  component: `const copy = { vi: {...}, en: {...} }` and pick with
  `useLocale()` from `src/lib/i18n/provider.tsx`. Vietnamese first.
- Maps: `maplibre-gl` (already a dependency). No new npm dependencies.
- Tests: `bun test <file>` with `import { expect, test } from "bun:test"`, under
  `tests/features/`. Pure logic must be unit-tested without a database.
- Demo/pilot data must be visibly labelled (`is_demo = true` column and a
  "Dữ liệu thí điểm / mô phỏng" badge in UI).
- Do NOT edit: `drizzle/meta/*`, `src/db/schema.ts`, `src/lib/api-operations.ts`,
  `src/lib/i18n/*`, `package.json`, `database/roles/grants.sql`,
  `src/features/projects/access.ts`, `drizzle/0017_site_projects.sql`, or any
  file owned by another worker. The orchestrator wires migrations into the
  journal, grants and navigation afterwards.

## Coordinates

All points are WGS84 `{ lat: number; lng: number }`. Vietnam bounds: lat 8–24,
lng 102–110. GeoJSON uses `[lng, lat]` order.

## Tables

### 0017 (exists): `drizzle/0017_site_projects.sql`
- `site_projects(project_id, name, sector ∈ retail|manufacturing|logistics|enterprise, criteria jsonb, owner_actor, created_at, updated_at)`
- `site_project_members(project_id, actor, role ∈ owner|editor|viewer, invited_by, created_at)` PK(project_id, actor). Creating a project inserts the owner row.
- `site_project_candidates(candidate_id, project_id, name, address, latitude, longitude, source ∈ manual|csv|parcel, parcel_id uuid null, note, created_by, created_at)` — this IS the project shortlist. Unique (project_id, parcel_id).
- `site_project_reference_points(point_id, project_id, kind ∈ own_store|competitor|point_of_sale, name, latitude, longitude, created_by, created_at)`
- `site_project_snapshots(snapshot_id, project_id, label, payload jsonb, created_by, created_at)`
- `site_project_surveys(survey_id, project_id, candidate_id null, scheduled_for timestamptz, note, status ∈ planned|done|cancelled, created_by, created_at)`

### 0018 parcels (owner: W9) `drizzle/0018_industrial_parcels.sql`
- `industrial_parks(park_id uuid pk, code text unique, name text, province_code text, partner_name text, partner_url text (https), is_demo bool default true, boundary geometry(MultiPolygon,4326) not null)`
- `industrial_parcels(parcel_id uuid pk, park_id fk, code text, kind ∈ land|factory|warehouse, area_m2 numeric > 0, lease_status ∈ available|reserved|leased|unknown, expected_handover date null, confirmed_at date not null, is_demo bool default true, boundary geometry(MultiPolygon,4326) not null, updated_at timestamptz default now())`, unique(park_id, code), GIST index on boundary.
- `industrial_parcel_events(event_id uuid pk, parcel_id fk, field text, old_value text null, new_value text null, changed_at timestamptz default now())` — written by the repository whenever lease_status changes or a parcel is created (field='created').

### 0019 RFI (owner: W12) `drizzle/0019_project_rfis.sql`
- `project_rfis(rfi_id uuid pk, project_id fk site_projects cascade, title text, questions jsonb not null /* RfiQuestion[] */, status ∈ draft|sent|closed, due_date date null, created_by, created_at)`
- `project_rfi_recipients(recipient_id uuid pk, rfi_id fk cascade, candidate_id fk site_project_candidates cascade, contact_label text, token_hash text unique not null /* sha256 hex of the response token */, status ∈ pending|responded|declined, responded_at timestamptz null)`
- `project_rfi_answers(recipient_id fk cascade, question_id text, value text, PK(recipient_id, question_id))`

### 0020 monitoring (owner: W15) `drizzle/0020_project_monitoring.sql`
- `project_saved_searches(search_id uuid pk, project_id fk cascade, label text, criteria jsonb /* ParcelSearchCriteria */, created_by, created_at, last_evaluated_at timestamptz null)`
- `project_notifications(notification_id uuid pk, project_id fk cascade, kind ∈ new_matching_parcel|lease_status_changed|data_release, title text, body text, ref_id text null, dedupe_key text not null, created_at, read_at timestamptz null)`, unique(project_id, dedupe_key).

### 0021 flood (owner: W19) `drizzle/0021_flood_hazard.sql`
- `flood_sources(source_id uuid pk, code text unique, name text, provider text, url text https, return_period text /* e.g. '1-in-100 năm' or 'Lũ 2020' */, period_label text, resolution_m numeric, is_demo bool default true, coverage geometry(MultiPolygon,4326) not null /* where data exists */)`
- `flood_hazard_zones(zone_id uuid pk, source_id fk cascade, depth_class ∈ low|medium|high|very_high /* <0.5, 0.5-1, 1-2, >2 m */, geom geometry(MultiPolygon,4326) not null)`, GIST index.

## Shared TypeScript contracts

```ts
// src/features/projects/types.ts  (owner W1)
export type ProjectSector = "retail" | "manufacturing" | "logistics" | "enterprise";
export type Project = { id: string; name: string; sector: ProjectSector; criteria: Record<string, unknown>; ownerActor: string; createdAt: string; updatedAt: string; role: "owner" | "editor" | "viewer" };
export type ProjectCandidate = { id: string; projectId: string; name: string; address: string | null; lat: number; lng: number; source: "manual" | "csv" | "parcel"; parcelId: string | null; note: string | null; createdAt: string };
export type ReferencePoint = { id: string; projectId: string; kind: "own_store" | "competitor" | "point_of_sale"; name: string; lat: number; lng: number };

// src/features/projects/repository.ts  (owner W1)
export async function addCandidates(projectId: string, actor: string, rows: { name: string; address: string | null; lat: number; lng: number; source: "manual" | "csv" | "parcel"; parcelId?: string | null; note?: string | null }[]): Promise<ProjectCandidate[]>;   // single transaction; parcel duplicates skipped (on conflict do nothing)
export async function listCandidates(projectId: string): Promise<ProjectCandidate[]>;
export async function getCandidate(projectId: string, candidateId: string): Promise<ProjectCandidate | null>;
export async function listReferencePoints(projectId: string): Promise<ReferencePoint[]>;

// src/features/candidate-import/parse.ts  (owner W4)
export type ImportRowInput = Record<string, string>;
export type ImportRowResult =
  | { line: number; ok: true; name: string; address: string | null; lat: number; lng: number; duplicateOf: "file" | "project" | null; duplicateLine?: number }
  | { line: number; ok: false; errors: string[] /* Vietnamese messages */ };
export function parseCsv(text: string): { headers: string[]; rows: ImportRowInput[] };   // RFC4180, BOM, ; or , delimiter
export function validateImportRows(rows: ImportRowInput[], existing: { name: string; lat: number; lng: number }[]): ImportRowResult[];
// columns (case/diacritic-insensitive): name|ten|tên, address|dia_chi|địa chỉ, lat|latitude|vi_do|vĩ độ, lng|lon|longitude|kinh_do|kinh độ
// duplicate = same normalized name within 50 m, or any two points within 10 m. Rows without coordinates → error "Thiếu tọa độ (chưa hỗ trợ geocode địa chỉ)".
export const IMPORT_MAX_ROWS = 2000;

// src/features/isochrone/model.ts  (owner W6)
export type LngLat = [number, number];
export type IsochroneBand = { minutes: 10 | 20 | 30; polygon: LngLat[] /* closed ring */ };
export type IsochroneResult = { origin: { lat: number; lng: number }; mode: "network" | "simulated"; provider: string; bands: IsochroneBand[] };
export function simulateIsochrones(origin: { lat: number; lng: number }, minutes?: (10 | 20 | 30)[]): IsochroneResult;   // mode "simulated"; deterministic; irregular 36-vertex ring using assumed avg speeds (urban 25 km/h) and 1.3 road-detour factor
export function pointInPolygon(point: LngLat, ring: LngLat[]): boolean;
export function countWithinBands<T extends { lat: number; lng: number }>(bands: IsochroneBand[], items: T[]): { minutes: number; count: number; items: T[] }[];   // cumulative per band
export function polygonAreaKm2(ring: LngLat[]): number;

// src/features/isochrone/provider.ts  (owner W7)
export async function fetchIsochrones(origin: { lat: number; lng: number }): Promise<IsochroneResult>;
// If env ISOCHRONE_URL is set (Valhalla-compatible /isochrone, costing=auto, contours 10/20/30, polygons=true) → mode "network", provider "valhalla". Timeout 6 s. On any failure or no env → simulateIsochrones(origin) (mode "simulated").

// src/features/overlap/model.ts  (owner W17)
export type OverlapRow = { pointId: string; name: string; kind: ReferencePoint["kind"]; minutes: number; overlapKm2: number; overlapShare: number /* of candidate band area, 0..1 */ };
export function computeOverlap(candidate: IsochroneResult, others: { point: ReferencePoint; iso: IsochroneResult }[]): OverlapRow[];   // pure TS polygon clipping (Sutherland–Hodgman is NOT valid for concave; use grid sampling 80x80 over bbox), simulated if either side simulated

// src/features/parcels/types.ts  (owner W9)
export type ParcelKind = "land" | "factory" | "warehouse";
export type LeaseStatus = "available" | "reserved" | "leased" | "unknown";
export type Parcel = { id: string; parkId: string; parkName: string; provinceCode: string; code: string; kind: ParcelKind; areaM2: number; leaseStatus: LeaseStatus; expectedHandover: string | null; confirmedAt: string; isDemo: boolean; centroid: { lat: number; lng: number }; boundary: GeoJSON.MultiPolygon | { type: "MultiPolygon"; coordinates: number[][][][] } };
export type ParcelSearchCriteria = { provinceCodes?: string[]; kinds?: ParcelKind[]; minAreaM2?: number; maxAreaM2?: number; leaseStatuses?: LeaseStatus[]; handoverBefore?: string };
export function matchesCriteria(p: Pick<Parcel, "provinceCode" | "kind" | "areaM2" | "leaseStatus" | "expectedHandover">, c: ParcelSearchCriteria): boolean;   // in src/features/parcels/criteria.ts (owner W9)

// src/features/parcels/repository.ts  (owner W10)
export async function searchParcels(c: ParcelSearchCriteria, limit?: number): Promise<Parcel[]>;
export async function getParcel(parcelId: string): Promise<Parcel | null>;
export async function listParcelEventsSince(since: string | null): Promise<{ eventId: string; parcelId: string; field: string; oldValue: string | null; newValue: string | null; changedAt: string }[]>;

// src/features/rfi/types.ts  (owner W12)
export type RfiQuestion = { id: string; topic: "site" | "power" | "wastewater" | "handover" | "other"; prompt: string; answerType: "text" | "number" | "date" | "yes_no"; unit?: string };
export const DEFAULT_RFI_QUESTIONS: RfiQuestion[];   // site area m2, ceiling height, power kVA available, voltage, wastewater treatment capacity m3/day, discharge standard, handover date, lease term years
// src/features/rfi/repository.ts  (owner W12)
export async function createRfi(projectId: string, actor: string, input: { title: string; questions: RfiQuestion[]; dueDate: string | null; candidateIds: string[] }): Promise<{ rfiId: string; links: { candidateId: string; token: string }[] }>;  // token = randomBytes(32).toString("base64url"), store sha256 hex
export async function listRfis(projectId: string): Promise<{ id: string; title: string; status: string; dueDate: string | null; recipients: number; responded: number }[]>;
export async function getRfiComparison(projectId: string, rfiId: string): Promise<{ rfi: { id: string; title: string; questions: RfiQuestion[]; status: string }; recipients: { recipientId: string; candidateId: string; candidateName: string; status: string; respondedAt: string | null; answers: Record<string, string> }[] } | null>;
export async function getRfiByToken(token: string): Promise<{ recipientId: string; title: string; candidateName: string; questions: RfiQuestion[]; status: string; closed: boolean } | null>;
export async function submitRfiAnswers(token: string, answers: Record<string, string>, decline?: boolean): Promise<"ok" | "not_found" | "closed" | "already_responded">;
export async function setRfiStatus(projectId: string, rfiId: string, status: "draft" | "sent" | "closed"): Promise<boolean>;

// src/features/monitoring/evaluate.ts  (owner W15) — pure
export type MonitorEvent = { kind: "new_matching_parcel" | "lease_status_changed" | "data_release"; title: string; body: string; refId: string | null; dedupeKey: string };
export function evaluateMonitors(input: { searches: { searchId: string; label: string; criteria: ParcelSearchCriteria }[]; savedParcelIds: string[]; parcelEvents: { eventId: string; parcelId: string; field: string; oldValue: string | null; newValue: string | null }[]; parcels: Record<string, Parcel>; releases: { releaseId: string; label: string; affectedProvinceCodes: string[] }[]; candidateProvinceCodes: string[] }): MonitorEvent[];
// src/features/monitoring/repository.ts  (owner W15)
export async function runProjectMonitors(projectId?: string): Promise<{ projects: number; created: number }>;   // inserts notifications with on conflict (project_id, dedupe_key) do nothing
export async function listNotifications(projectId: string, unreadOnly?: boolean): Promise<{ id: string; kind: string; title: string; body: string; refId: string | null; createdAt: string; readAt: string | null }[]>;
export async function markNotificationsRead(projectId: string, ids: string[]): Promise<number>;
export async function createSavedSearch(projectId: string, actor: string, label: string, criteria: ParcelSearchCriteria): Promise<string>;
export async function listSavedSearches(projectId: string): Promise<{ id: string; label: string; criteria: ParcelSearchCriteria; lastEvaluatedAt: string | null }[]>;
export async function deleteSavedSearch(projectId: string, searchId: string): Promise<boolean>;

// src/features/flood/repository.ts  (owner W19)
export type FloodScreening = { target: "parcel" | "candidate" | "access_road"; covered: boolean /* false = vùng thiếu dữ liệu */; coveredShare: number; maxDepthClass: "none" | "low" | "medium" | "high" | "very_high"; shareByClass: Record<"low" | "medium" | "high" | "very_high", number>; source: { code: string; name: string; provider: string; url: string; returnPeriod: string; periodLabel: string; resolutionM: number; isDemo: boolean } | null };
export async function screenFloodForPoint(point: { lat: number; lng: number }, bufferM?: number): Promise<FloodScreening>;          // default 100 m buffer
export async function screenFloodForParcel(parcelId: string): Promise<FloodScreening>;
export async function screenFloodForRoute(line: [number, number][] /* [lng,lat] */, bufferM?: number): Promise<FloodScreening>;  // access road, default 15 m buffer
export async function listFloodSources(): Promise<{ code: string; name: string; provider: string; url: string; returnPeriod: string; periodLabel: string; resolutionM: number; isDemo: boolean; coverage: { type: "MultiPolygon"; coordinates: number[][][][] } }[]>;
```

## API routes (owner → path)

| Owner | Method + path | Notes |
|---|---|---|
| W2 | `GET/POST /api/projects` | list my projects / create (body: name, sector, criteria) |
| W2 | `GET/PATCH/DELETE /api/projects/[projectId]` | view / edit (name, sector, criteria) / own |
| W2 | `GET/POST/DELETE /api/projects/[projectId]/members` | view / own; body `{ actor, role: "editor"|"viewer" }`; DELETE `?actor=` |
| W2 | `GET/POST/DELETE /api/projects/[projectId]/candidates` | view / edit; DELETE `?candidateId=` |
| W2 | `GET/POST /api/projects/[projectId]/snapshots` | view / edit; POST body `{ label }` → server builds payload from project + candidates + criteria |
| W2 | `GET/POST/PATCH /api/projects/[projectId]/surveys` | view / edit |
| W2 | `GET/POST/DELETE /api/projects/[projectId]/reference-points` | view / edit |
| W5 | `POST /api/projects/[projectId]/candidates/import` | edit; JSON `{ csv: string, commit: boolean }`, max 1 MB; returns `{ rows: ImportRowResult[], summary: {valid, invalid, duplicates}, inserted?: number }`; commit inserts only `ok && duplicateOf === null` rows |
| W7 | `GET /api/map/isochrone?lat=&lng=&projectId=` | public when no projectId; with projectId requires view. Returns `IsochroneResult` + `counts` per band for: infrastructure POIs (from published infrastructure_pois), and (with projectId) reference points by kind |
| W10 | `GET /api/parcels?province=&kind=&minArea=&maxArea=&status=&handoverBefore=` | public, returns GeoJSON FeatureCollection of parcels (properties = Parcel minus boundary) |
| W10 | `POST /api/projects/[projectId]/parcels` | edit; body `{ parcelId }` → addCandidates with source "parcel", name `${parkName} · ${code}`, centroid |
| W13 | `GET/POST /api/projects/[projectId]/rfis`, `GET/PATCH /api/projects/[projectId]/rfis/[rfiId]` | create requires edit **and** identity.role === "steward"; comparison GET requires view |
| W13 | `GET/POST /api/rfi-responses/[token]` | public responder form; token regex `^[A-Za-z0-9_-]{43}$`; POST JSON `{ answers, decline? }` |
| W16 | `GET/POST/PATCH /api/projects/[projectId]/notifications`, `GET/POST/DELETE /api/projects/[projectId]/saved-searches` | view / edit; notifications POST = run monitors for that project (edit) ; PATCH body `{ ids }` marks read |
| W18 | `GET /api/projects/[projectId]/overlap?candidateId=` | view; candidate iso + iso for every reference point; returns `{ mode, rows: OverlapRow[], notice }` |
| W20 | `GET /api/flood/screen?parcelId=` or `?lat=&lng=` or `POST` `{ line }`; `GET /api/flood/sources` | public |

## UI components (owner → file). Orchestrator mounts them into pages.

| Owner | Component file | Props |
|---|---|---|
| W3 | `src/app/projects/page.tsx`, `src/app/projects/[projectId]/page.tsx`, `src/features/projects/ProjectList.tsx`, `ProjectWorkspace.tsx`, `ProjectMembers.tsx`, `ProjectSnapshots.tsx`, `ProjectSurveys.tsx`, `src/features/projects/projects.module.css` | Workspace has tabs; it renders a `<section data-slot="...">` placeholder per feature that the orchestrator later fills: `import`, `parcels`, `isochrone`, `overlap`, `rfi`, `notifications`, `flood` |
| W5 | `src/features/candidate-import/CandidateImport.tsx` | `{ projectId: string; onImported?: () => void }` |
| W8 | `src/features/isochrone/IsochronePanel.tsx` | `{ origin: {lat,lng}; projectId?: string; label?: string }` (own small maplibre map) |
| W11 | `src/features/parcels/ParcelCatalog.tsx`, `src/app/parcels/page.tsx` | `{ projectId?: string }` |
| W14 | `src/features/rfi/RfiPanel.tsx` (`{ projectId, candidates: ProjectCandidate[], canEdit: boolean, isSteward: boolean }`), `src/app/rfi/[token]/page.tsx` + `src/features/rfi/RfiResponseForm.tsx` |
| W16 | `src/features/monitoring/NotificationsPanel.tsx` | `{ projectId: string; canEdit: boolean }` |
| W18 | `src/features/overlap/OverlapPanel.tsx` | `{ projectId: string; candidates: ProjectCandidate[] }` |
| W20 | `src/features/flood/FloodScreeningPanel.tsx` | `{ parcelId?: string; point?: {lat,lng}; accessRoute?: [number,number][] }` |
