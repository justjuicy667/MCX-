# SitePack

PDF markup, photo editing, survey point editing, 3D preview, geospatial file conversion and email packaging, all in the browser. No server and no build step.

## Run it
- **GitHub Pages:** repository Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
- **Locally:** `python3 -m http.server`, then open http://localhost:8000

An internet connection is needed to load the libraries from public CDNs.

## Files
| File | Contents |
|---|---|
| `index.html` | Page layout and library links |
| `style.css` | Styling |
| `geo.js` | File readers, writers, coordinate and surface maths |
| `app.js` | PDF, photo, survey, email and backup features |

## Formats
**Reads:** CSV, TXT, XYZ, PTS, DXF, LandXML, GeoJSON, KML, KMZ, GPX, zipped Shapefile, LAS, ASCII grid, GeoTIFF elevation, OBJ, STL, ASCII PLY.
**Writes:** CSV, XYZ, DXF, LandXML, GeoJSON, KML, KMZ, GPX, Shapefile, LAS, ASCII grid, OBJ, STL, PLY, contour DXF, plan PDF.
**Not supported:** DWG, LAZ, E57, RCP, IFC, RVT, File Geodatabase, GeoPackage.

## Limitations
- Check converted coordinates against known control before relying on them.
- No vertical datum conversion. NAD83 and WGS 84 are treated as identical.
- Breaklines do not constrain the surface.
- Auto-save is per browser. Keep backup files.
- Coordinate conversion and GeoTIFF import have not been tested.

## Third-party libraries
PDF.js, pdf-lib, JSZip, Proj4js, Delaunator, geotiff.js. Each has its own licence.
