/**
 * MapLibre's own stylesheet: the selected point's name bubble and the logo mark
 * need its positioning rules, which the WeMap SDK keeps under `mapboxgl-*`
 * instead. Only the hybrid MapLibre canvas loads this, so the five study tabs,
 * which keep the genuine SDK, never download it.
 */
import "maplibre-gl/dist/maplibre-gl.css";
