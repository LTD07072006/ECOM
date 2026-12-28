# Huế regional terrain

`public/hue-dem/9` contains nine unmodified Mapzen Terrain Tiles (Terrarium RGB, 256 px), XYZ x=408–410 and y=231–233. To replace a tile, copy `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/{x}/{y}.png` to the same coordinates and check its `x-amz-meta-x-imagery-sources` header. Do not optimize or recolor the PNGs: RGB encodes metres as `256R + G + B/256 − 32768`.

The [AWS dataset license](https://registry.opendata.aws/terrain-tiles/) points to [Mapzen attribution requirements](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The source headers for these tiles identify only these US government datasets:

- Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.
- Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration.

Attach after MapLibre style load in 3D only; detach before removing the map or replacing its style. HueBasemapAttribution credits the terrain sources in 3D. The adapter uses true-scale relief at zoom 9 to below 12. The single zoom level samples roughly every 290 m near Huế and includes offshore bathymetry. It is for regional context, not building placement, surveying or flood analysis. Outside the packaged extent there is no DEM. No external tiles are requested at runtime.
