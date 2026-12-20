/**
 * The WeMap SDK's own stylesheet: only the genuine SDK canvas needs its
 * `mapboxgl-*` positioning rules. Kept behind a dynamic import so the four
 * pages that offer WeMap as an opt-in download no package CSS before the
 * reader actually chooses WeMap.
 */
import "wemap-gl-js/wemap-gl.css";
