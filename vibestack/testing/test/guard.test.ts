import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});


describe("shellWrites geospatial tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a geospatial tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["gdal_translate -of COG -co COMPRESS=ZSTD gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate -srcwin 0 0 512 512 -b 1 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate -a_srs EPSG:4326 -a_ullr -180 90 180 -90 gen/in.png gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate gen/in.tif /vsistdout/", []],
    ["gdal_translate https://example.com/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalwarp -t_srs EPSG:3857 -tr 10 10 -r bilinear gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalwarp -te -180 -90 180 90 -cutline gen/mask.shp -crop_to_cutline gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalwarp -overwrite gen/a.tif gen/b.tif gen/mosaic.tif", ["/repo/gen/mosaic.tif"]],
    ["gdal_rasterize -a burn -tr 30 30 gen/in.gpkg gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_contour -a elev -i 10 gen/dem.tif gen/contours.gpkg", ["/repo/gen/contours.gpkg"]],
    ["gdal_grid -zfield elev -a invdist -txe 0 100 -tye 0 100 -outsize 10 10 gen/points.gpkg gen/grid.tif", ["/repo/gen/grid.tif"]],
    ["gdal_proximity -values 1 -distunits GEO gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_sieve -st 100 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_fillnodata -md 10 -o COMPRESS=LZW gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_fillnodata gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdaldem hillshade gen/dem.tif gen/hill.tif", ["/repo/gen/hill.tif"]],
    ["gdaldem color-relief gen/dem.tif gen/colors.txt gen/relief.tif", ["/repo/gen/relief.tif"]],
    ["gdaldem slope -s 111120 gen/dem.tif gen/slope.tif", ["/repo/gen/slope.tif"]],
    ["gdal_polygonize gen/class.tif gen/out.gpkg", ["/repo/gen/out.gpkg"]],
    ["gdal_polygonize -mask gen/mask.tif gen/class.tif gen/out.gpkg zones value", ["/repo/gen/out.gpkg"]],
    ["gdal_calc.py -A gen/a.tif -B gen/b.tif --calc=(A+B)/2 --outfile=gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_calc -A gen/a.tif --calc A*2 --outfile gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_merge.py -o gen/mosaic.tif gen/a.tif gen/b.tif", ["/repo/gen/mosaic.tif"]],
    ["gdal_merge -init 0 -n 0 gen/a.tif gen/b.tif", []],
    ["gdal2tiles.py -z 13-17 --xyz gen/ortho.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles gen/ortho.tif", ["/repo/gen/ortho"]],
    ["gdal2xyz.py gen/dem.tif gen/xyz.txt", ["/repo/gen/xyz.txt"]],
    ["gdal2xyz gen/dem.tif", []],
    ["gdal_create -of GTiff -outsize 100 100 -bands 3 gen/empty.tif", ["/repo/gen/empty.tif"]],
    ["gdaladdo -r average gen/dem.tif 2 4 8", ["/repo/gen/dem.tif"]],
    ["gdaladdo -ro gen/dem.tif 2 4", []],
    ["gdal_edit.py -a_srs EPSG:4326 gen/dem.tif", ["/repo/gen/dem.tif"]],
    ["gdalinfo gen/dem.tif", []],
    ["gdalinfo -stats gen/dem.tif", ["/repo/gen/dem.tif.aux.xml"]],
    ["gdalinfo -json -hist gen/dem.tif", ["/repo/gen/dem.tif.aux.xml"]],
    ["gdalmanage copy gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage rename gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage delete gen/in.tif", []],
    ["gdaltransform -s_srs EPSG:4326 -t_srs EPSG:3857", []],
    ["gdalsrsinfo EPSG:4326", []],
    ["listgeo gen/dem.tif", []],
    ["listgeo -tfw gen/dem.tif", ["/repo/gen/dem.tfw"]],
    ["geotifcp -g gen/meta.txt gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["ogr2ogr -f GPKG gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -t_srs EPSG:4326 -where \"pop > 1000\" gen/out.geojson gen/in.gpkg", ["/repo/gen/out.geojson"]],
    ["ogr2ogr -update -append gen/out.gpkg gen/in.geojson -nln roads", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -sql 'SELECT * FROM roads' gen/out.gpkg gen/in.gpkg", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -f GeoJSON /vsistdout/ gen/in.gpkg", []],
    ["ogr2ogr gen/out.gpkg PG:dbname=gis", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -clipsrc gen/mask.shp -spat -10 -10 10 10 gen/out.gpkg gen/in.gpkg", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -clipsrc -10 -10 10 10 gen/out.gpkg gen/in.gpkg", ["/repo/gen/out.gpkg"]],
    ["ogrtindex gen/index.gpkg gen/a.tif gen/b.tif", ["/repo/gen/index.gpkg"]],
    ["ogrinfo -so gen/in.gpkg", []],
    ["ogrinfo -al gen/in.gpkg roads", []],
    ["gdal raster convert gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal raster reproject --dst-crs EPSG:3857 -i gen/in.tif -o gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal raster clip --bbox -10,-10,10,10 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal raster mosaic gen/a.tif gen/b.tif gen/mosaic.tif", ["/repo/gen/mosaic.tif"]],
    ["gdal vector convert --output=gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["gdal vector reproject --dst-crs EPSG:3857 gen/in.gpkg gen/out.gpkg", ["/repo/gen/out.gpkg"]],
    ["gdal convert gen/in.tif gen/out.gpkg", ["/repo/gen/out.gpkg"]],
    ["gdal raster info gen/in.tif", []],
    ["gdal vector info gen/in.gpkg", []],
    ["gdal raster edit --crs EPSG:4326 gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdal raster overviews add gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdal pipeline read gen/in.tif ! reproject --dst-crs EPSG:3857 ! write gen/out.tif --overwrite", ["/repo/gen/out.tif"]],
    ["gdal pipeline read gen/in.tif ! write --output=gen/out.tif", ["/repo/gen/out.tif"]],
    ["rio convert gen/in.tif gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["rio warp --dst-crs EPSG:3857 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["rio merge gen/a.tif gen/b.tif gen/mosaic.tif", ["/repo/gen/mosaic.tif"]],
    ["rio merge -o gen/mosaic.tif gen/a.tif gen/b.tif", ["/repo/gen/mosaic.tif"]],
    ["rio stack gen/red.tif gen/green.tif gen/rgb.tif", ["/repo/gen/rgb.tif"]],
    ["rio clip gen/in.tif gen/out.tif --bounds -10 -10 10 10", ["/repo/gen/out.tif"]],
    ["rio mask gen/in.tif gen/out.tif --geojson-mask gen/mask.geojson", ["/repo/gen/out.tif"]],
    ["rio rasterize --like gen/template.tif gen/features.geojson gen/out.tif", ["/repo/gen/out.tif"]],
    ["rio calc --name a=gen/a.tif 'a+1' gen/out.tif", ["/repo/gen/out.tif"]],
    ["rio create --count 1 --dtype uint8 --crs EPSG:4326 gen/empty.tif", ["/repo/gen/empty.tif"]],
    ["rio edit-info --crs EPSG:4326 gen/in.tif", ["/repo/gen/in.tif"]],
    ["rio overview --build gen/in.tif", ["/repo/gen/in.tif"]],
    ["rio overview gen/in.tif", []],
    ["rio info gen/in.tif", []],
    ["rio bounds gen/in.tif", []],
    ["rio sample gen/in.tif", []],
    ["rio cogeo create gen/in.tif gen/cog.tif", ["/repo/gen/cog.tif"]],
    ["rio cogeo validate gen/cog.tif", []],
    ["fio info gen/in.geojson", []],
    ["fio load gen/in.geojson", []],
    ["qgis_process run native:buffer -- INPUT=gen/roads.gpkg DISTANCE=25 OUTPUT=gen/buffer.gpkg", ["/repo/gen/buffer.gpkg"]],
    ["qgis_process --json run native:reprojectlayer -- INPUT=gen/in.gpkg TARGET_CRS=EPSG:3857 OUTPUT=gen/out.gpkg", ["/repo/gen/out.gpkg"]],
    ["qgis_process run gdal:warpreproject -- INPUT=gen/in.tif TARGET_CRS=EPSG:3857 OUTPUT_RASTER=gen/out.tif", ["/repo/gen/out.tif"]],
    ["qgis_process run native:buffer -- INPUT=gen/in.gpkg OUTPUT=TEMPORARY_OUTPUT", []],
    ["qgis_process run native:buffer -- INPUT=gen/in.gpkg OUTPUT=memory:buffer", []],
    ["qgis_process list", []],
    ["qgis_process help native:buffer", []],
    ["grass -c EPSG:4326 gen/location --exec r.out.gdal input=dem output=gen/dem.tif", ["/repo/gen/location", "/repo/gen/dem.tif"]],
    ["grass gen/location/PERMANENT --exec v.out.ogr input=roads output=gen/roads.gpkg", ["/repo/gen/roads.gpkg"]],
    ["grass --tmp-location EPSG:4326 --exec r.in.gdal input=gen/dem.tif output=dem", []],
    ["grass --tmp-location EPSG:4326 --exec r.mapcalc expression='x=dem+1'", []],
    ["saga_cmd ta_morphometry 0 -ELEVATION gen/dem.sgrd -OUTPUT gen/slope.sgrd", ["/repo/gen/slope.sgrd"]],
    ["saga_cmd shapes_polygons 6 -POLYGONS gen/in.shp -OUTPUT=gen/out.shp", ["/repo/gen/out.shp"]],
    ["whitebox_tools --run=Buffer --input=gen/in.shp --output=gen/out.shp", ["/repo/gen/out.shp"]],
    ["whitebox_tools -r=Buffer -i=gen/in.shp -o=gen/out.shp", ["/repo/gen/out.shp"]],
    ["whitebox_tools --run Slope --input gen/dem.tif --output gen/slope.tif", ["/repo/gen/slope.tif"]],
    ["gmt begin gen/map pdf", ["/repo/gen/map.pdf"]],
    ["gmt begin gen/map png", ["/repo/gen/map.png"]],
    ["gmt grdcut gen/dem.grd -R-10/10/-10/10 -Ggen/clip.grd", ["/repo/gen/clip.grd"]],
    ["gmt grdsample gen/dem.grd -I1m -Ggen/resampled.grd", ["/repo/gen/resampled.grd"]],
    ["gmt surface gen/xyz.txt -R-10/10/-10/10 -I1m -G gen/grid.grd", ["/repo/gen/grid.grd"]],
    ["gmt grdmath gen/a.grd gen/b.grd ADD = gen/out.grd", ["/repo/gen/out.grd"]],
    ["gmt grdedit gen/grid.grd -D+x -D+y", ["/repo/gen/grid.grd"]],
    ["gmt psconvert gen/map.ps -Tf -A -Fgen/map", ["/repo/gen/map.pdf"]],
    ["gmt grdinfo gen/dem.grd", []],
    ["gmt convert gen/in.gmt", []],
    ["gmt makecpt -Ctopo", []],
    ["pdal translate gen/in.laz gen/out.laz", ["/repo/gen/out.laz"]],
    ["pdal translate gen/in.laz gen/out.laz reprojection --filters.reprojection.out_srs=EPSG:4326", ["/repo/gen/out.laz"]],
    ["pdal translate -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["pdal merge gen/a.laz gen/b.laz gen/merged.laz", ["/repo/gen/merged.laz"]],
    ["pdal ground gen/in.laz gen/ground.laz", ["/repo/gen/ground.laz"]],
    ["pdal density gen/in.laz gen/density.tif", ["/repo/gen/density.tif"]],
    ["pdal sort gen/in.laz gen/sorted.laz --dimension X", ["/repo/gen/sorted.laz"]],
    ["pdal split -i gen/in.laz -o gen/tile.las --length 100", ["/repo/gen/tile.las"]],
    ["pdal tile gen/in.laz gen/tile.laz --length 100", ["/repo/gen/tile.laz"]],
    ["pdal random --count 1000 gen/random.las", ["/repo/gen/random.las"]],
    ["pdal tindex create gen/index.gpkg -f GPKG --lyr_name tiles gen/a.laz gen/b.laz", ["/repo/gen/index.gpkg"]],
    ["pdal tindex merge --tindex gen/index.gpkg --filespec gen/merged.laz --polygon 'POLYGON ((0 0, 1 0, 1 1, 0 0))'", ["/repo/gen/merged.laz"]],
    ["pdal info --summary gen/in.laz", []],
    ["pdal pipeline gen/pipeline.json", []],
    ["pdal pipeline --writers.las.filename=gen/out.laz gen/pipeline.json", ["/repo/gen/out.laz"]],
    ["las2las -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasground -i gen/in.laz -odir gen/ground -olaz", ["/repo/gen/ground"]],
    ["lasmerge -i gen/a.laz -i gen/b.laz -merged -o gen/merged.laz", ["/repo/gen/merged.laz"]],
    ["laszip -i gen/in.las -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["las2txt -i gen/in.laz -o gen/out.txt", ["/repo/gen/out.txt"]],
    ["txt2las -i gen/in.txt -o gen/out.las", ["/repo/gen/out.las"]],
    ["lasclassify -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasheight -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasclip -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lassplit -i gen/in.laz -odir gen/split -olaz", ["/repo/gen/split"]],
    ["lastile -i gen/in.laz -odir gen/tiles -olaz -tile_size 1000", ["/repo/gen/tiles"]],
    ["lasgrid -i gen/in.laz -o gen/grid.tif", ["/repo/gen/grid.tif"]],
    ["las2dem -i gen/in.laz -o gen/dem.tif", ["/repo/gen/dem.tif"]],
    ["lasboundary -i gen/in.laz -o gen/boundary.shp", ["/repo/gen/boundary.shp"]],
    ["lascanopy -i gen/in.laz -o gen/canopy.tif", ["/repo/gen/canopy.tif"]],
    ["lasthin -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lassort -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lascolor -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasduplicate -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasnoise -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasvoxel -i gen/in.laz -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["las2shp -i gen/in.laz -o gen/out.shp", ["/repo/gen/out.shp"]],
    ["blast2dem -i gen/in.laz -o gen/dem.tif", ["/repo/gen/dem.tif"]],
    ["lasindex -i gen/in.laz", ["/repo/gen/in.lax"]],
    ["lasindex64 -i gen/in.las", ["/repo/gen/in.lax"]],
    ["lasindex -i gen/in.laz -append", ["/repo/gen/in.laz"]],
    ["lasinfo -i gen/in.laz", []],
    ["lasview -i gen/in.laz", []],
    ["entwine build -i gen/in.laz -o gen/ept", ["/repo/gen/ept"]],
    ["entwine merge -i gen/a -i gen/b -o gen/merged", ["/repo/gen/merged"]],
    ["entwine info gen/ept", []],
    ["PotreeConverter gen/in.laz -o gen/potree", ["/repo/gen/potree"]],
    ["PotreeConverter gen/in.laz --outdir gen/potree", ["/repo/gen/potree"]],
    ["CloudCompare -SILENT -O gen/in.ply -SAVE_CLOUDS FILE gen/out.ply", ["/repo/gen/out.ply"]],
    ["CloudCompare -O gen/in.ply", []],
    ["tippecanoe -o gen/tiles.mbtiles -Z5 -z14 gen/in.geojson", ["/repo/gen/tiles.mbtiles"]],
    ["tippecanoe --output-to-directory gen/tiles gen/in.geojson", ["/repo/gen/tiles"]],
    ["tippecanoe -e gen/tiles gen/in.geojson", ["/repo/gen/tiles"]],
    ["tile-join -o gen/joined.mbtiles gen/a.mbtiles gen/b.mbtiles", ["/repo/gen/joined.mbtiles"]],
    ["tilemaker gen/in.osm.pbf --config gen/config.json --process gen/process.lua --output gen/tiles.mbtiles", ["/repo/gen/tiles.mbtiles"]],
    ["planetiler --area=monaco --output=gen/monaco.mbtiles", ["/repo/gen/monaco.mbtiles"]],
    ["planetiler --osm-path=gen/in.osm.pbf --output=gen/tiles.mbtiles", ["/repo/gen/tiles.mbtiles"]],
    ["mb-util gen/tiles.mbtiles gen/tiles", ["/repo/gen/tiles"]],
    ["pmtiles convert gen/in.mbtiles gen/out.pmtiles", ["/repo/gen/out.pmtiles"]],
    ["pmtiles extract gen/in.pmtiles gen/out.pmtiles --bbox=-10,-10,10,10", ["/repo/gen/out.pmtiles"]],
    ["pmtiles show gen/in.pmtiles", []],
    ["pmtiles cluster gen/in.pmtiles", ["/repo/gen/in.pmtiles"]],
    ["osmium extract -b -10,-10,10,10 -o gen/extract.osm.pbf gen/in.osm.pbf", ["/repo/gen/extract.osm.pbf"]],
    ["osmium cat gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium merge gen/a.osm.pbf gen/b.osm.pbf -o gen/merged.osm.pbf", ["/repo/gen/merged.osm.pbf"]],
    ["osmium tags-filter gen/in.osm.pbf w/highway -o gen/roads.osm.pbf", ["/repo/gen/roads.osm.pbf"]],
    ["osmium export gen/in.osm.pbf -o gen/out.geojson", ["/repo/gen/out.geojson"]],
    ["osmium renumber gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium sort gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium apply-changes gen/in.osm.pbf gen/changes.osc -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium time-filter gen/in.osm.pbf 2026-01-01T00:00:00Z -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium getid gen/in.osm.pbf w123 -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium extract -c gen/config.json -d gen/extracts gen/in.osm.pbf", ["/repo/gen/extracts"]],
    ["osmium cat gen/in.osm.pbf", []],
    ["osmium fileinfo gen/in.osm.pbf", []],
    ["osmium show gen/in.osm.pbf", []],
    ["mapshaper gen/in.shp -buffer 100 -o gen/out.geojson", ["/repo/gen/out.geojson"]],
    ["mapshaper -i gen/in.geojson -simplify 10% -o format=geojson", []],
    ["mapshaper gen/in.shp -o -", []],
    ["imposm import -mapping gen/mapping.yaml -read gen/in.osm.pbf -cachedir gen/cache -write -connection postgis://localhost/gis", ["/repo/gen/cache"]],
    ["osm2pgsql -d gis gen/in.osm.pbf", []],
    ["otbcli_BandMath -il gen/in.tif -out gen/out.tif -exp 'im1b1*2'", ["/repo/gen/out.tif"]],
    ["otbcli_ExtractROI -in gen/in.tif -out gen/out.tif uint8", ["/repo/gen/out.tif"]],
    ["gpt gen/graph.xml -t gen/out.dim", ["/repo/gen/out.dim"]],
    ["gpt Land-Sea-Mask -Ssource=gen/in.dim -t gen/out.dim", ["/repo/gen/out.dim"]],
    ["gpt -h", []],
    ["shp2img -m gen/map.map -o gen/map.png", ["/repo/gen/map.png"]],
    ["legend -m gen/map.map -o gen/legend.png", ["/repo/gen/legend.png"]],
    ["scalebar -m gen/map.map -o gen/scalebar.png", ["/repo/gen/scalebar.png"]],
    ["nik2img.py -m gen/map.xml -o gen/map.png", ["/repo/gen/map.png"]],
    ["pgsql2shp -f gen/roads.shp gis roads", ["/repo/gen/roads.shp"]],
    ["shp2pgsql gen/roads.shp roads", []],
    ["raster2pgsql gen/dem.tif dem", []],
    ["spatialite gen/db.sqlite 'CREATE TABLE t (id INTEGER)'", ["/repo/gen/db.sqlite"]],
    ["spatialite gen/db.sqlite", []],
    ["projsync --target-directory gen/proj-data", ["/repo/gen/proj-data"]],
    ["projsync --list-files", []],
    ["projinfo EPSG:4326", []],
    ["cs2cs EPSG:4326 EPSG:3857", []],
    ["ncks -O -v temp gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncrename -O -v temp,temperature gen/in.nc", ["/repo/gen/in.nc"]],
    ["ncatted -O -a units,temp,o,c,K gen/in.nc", ["/repo/gen/in.nc"]],
    ["ncap2 -O -s 'temp=temp+273.15' gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncrcat gen/a.nc gen/b.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncwa -O -a time gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncdiff -O gen/a.nc gen/b.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncpdq -O -a time,lat gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncdump -h gen/in.nc", []],
    ["ncgen -o gen/out.nc gen/in.cdl", ["/repo/gen/out.nc"]],
    ["h5repack -f GZIP=1 gen/in.h5 gen/out.h5", ["/repo/gen/out.h5"]],
    ["h5copy -i gen/in.h5 -o gen/out.h5 -s /temp -d /temp", ["/repo/gen/out.h5"]],
    ["h5import gen/in.txt -c gen/config.txt -o gen/out.h5", ["/repo/gen/out.h5"]],
    ["h5jam -i gen/in.h5 -u gen/block.txt -o gen/out.h5", ["/repo/gen/out.h5"]],
    ["h5unjam -i gen/in.h5 -o gen/out.h5 -u gen/block.txt", ["/repo/gen/out.h5"]],
    ["h5dump gen/in.h5", []],
    ["h5diff gen/a.h5 gen/b.h5", []],
    ["legend -o gen/legend.png", []],
    ["constructor -o gen/out.tif", []],
    ["ogr2ogr --constructor gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["gdal_translate --help", []],
    ["ogr2ogr --formats", []],
    ["cd gen && ogr2ogr out.gpkg in.geojson", ["/repo/gen/out.gpkg"]],
    ["sudo ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["/usr/bin/gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["ogr2ogr -f GPKG gen/out.gpkg gen/in.geojson && gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.gpkg", "/repo/gen/out.tif"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
  it("reads help and dry-run past option arity and --", () => {
    const arity: [string, string[]][] = [
    ["ogr2ogr -f --help gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["tippecanoe -o --dry-run gen/in.geojson", ["/repo/--dry-run"]],
    ["gdal_translate -- --help gen/out.tif", ["/repo/gen/out.tif"]],
    ["osmium extract -qo --help gen/in.osm.pbf", ["/repo/--help"]],
    ["gdalwarp -multi --help gen/in.tif gen/out.tif", []],
    ["tippecanoe --dry-run -o gen/tiles.mbtiles gen/in.geojson", []],
    ];
    for (const [command, expected] of arity) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
  it("reads a tool through its runner, module or jar", () => {
    const runners: [string, string[]][] = [
    ["conda run -n geo gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["conda run -n geo ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["uvx --from rasterio rio convert gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["npx mapshaper gen/in.shp -o gen/out.geojson", ["/repo/gen/out.geojson"]],
    ["xvfb-run -egen/err.log qgis_process run native:buffer -- INPUT=gen/in.gpkg OUTPUT=gen/out.gpkg", ["/repo/gen/err.log", "/repo/gen/out.gpkg"]],
    ["timeout -sKILL 600 ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["timeout -k5s 600 gdalwarp gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["python3 -m osgeo_utils.gdal_calc -A gen/a.tif --calc A --outfile=gen/out.tif", ["/repo/gen/out.tif"]],
    ["python3 -u gen/gdal_calc.py -A gen/a.tif --calc A --outfile=gen/out.tif", ["/repo/gen/out.tif"]],
    ["java -jar gen/planetiler.jar --download --area=monaco --output=gen/monaco.mbtiles", ["/repo/gen/monaco.mbtiles"]],
    ["python3 -m pip install rasterio", []],
    ["python3 -c 'import rasterio'", []],
    ["pnpm run tiles", []],
    ];
    for (const [command, expected] of runners) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
  it("stays silent on a name only the shell can resolve", () => {
    const unresolvable: [string, string[]][] = [
    ["tippecanoe -o 'gen/$tiles.mbtiles' gen/in.geojson", []],
    ["tippecanoe -o gen/tiles.mbtiles gen/in.geojson", ["/repo/gen/tiles.mbtiles"]],
    ];
    for (const [command, expected] of unresolvable) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
