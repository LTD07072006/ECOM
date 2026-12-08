# Vietnam Investor Platform

This glossary defines shared terms for published data, investment assessment, and site visits. It keeps map observations, evidence, and route estimates distinct.

## Site visit

**Candidate site**:
The location an investor is currently evaluating. It can come from place search or from a manually pinned coordinate.
_Avoid_: Selected place, target site, property (unless a verified property is meant).

**Pinned location**:
A candidate site placed directly on the map without requiring a geocoded address.
_Avoid_: Map marker, dropped pin (in user-facing copy).

**Nearby infrastructure**:
Published infrastructure points within 150 km of the candidate site.
_Avoid_: All infrastructure, accessible infrastructure (proximity alone does not prove access).

**Infrastructure POI**:
A published point of interest such as an airport, seaport, ICD, or industrial park.
_Avoid_: Facility (unless the source explicitly identifies a facility).

## Logistics

**Logistics destination**:
A catalogue infrastructure point selected as the endpoint for a route calculation.
_Avoid_: Nearby POI (a nearby POI is not necessarily selected for routing).

**Live route**:
A route calculated from the current routing provider with usable distance, duration, and geometry.
_Avoid_: Official route, guaranteed route, traffic-certified route.

**Baseline route**:
A dated or fallback estimate retained for comparison when a current route is unavailable or a fallback source is used.
_Avoid_: Live route, official estimate.

**Route not yet calculated**:
A route for the currently selected, ordered pair of stops that has not been assessed with those inputs. An estimate for the reverse direction is a different route.
_Avoid_: Unavailable route.

**Unavailable route**:
A route that was assessed but has no usable measurement. It must not be displayed as a zero-distance result or as a map line.
_Avoid_: Zero route, failed route, route not yet calculated.

## Shared state and evidence

**Nearby filter**:
A session-local selection of infrastructure kinds shown on the map. It is not included in shared URLs.
_Avoid_: Search filter (it does not change the candidate search).

**Shared site-visit state**:
The candidate label and coordinates, selected route destination, comparison candidates, and itinerary stops encoded in the URL. Calculated route responses and nearby filters are intentionally not shared.
_Avoid_: Saved project, persisted analysis.

**Advisory estimate**:
A route measurement suitable for early comparison, but not a traffic, truck-access, regulatory, or investment guarantee.
_Avoid_: Recommendation, commitment, guarantee.

## Published data and assessment

**Default published cohort**:
The published group of comparable observations used when no period is explicitly selected. Coverage counts places with a usable observation for the indicator, not unavailable placeholders, and takes precedence over recency.
_Avoid_: Latest release (the newest release may cover fewer places).

**Verified evidence**:
Published evidence that has been verified. It qualifies for official assessment only when it covers the selected places and meets the scenario’s evidence requirements; a self-reported draft does not replace it.
_Avoid_: Self-reported evidence, simulated evidence.
