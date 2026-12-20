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

describe("shellWrites geospatial tools", () => {
  it("counts the file a geospatial or earth-science tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate -of GTiff -co COMPRESS=LZW -a_srs EPSG:4326 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate -te 0 0 1 1 -outsize 100 100 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate -srcwin 0 0 10 10 gen/in.tif gen/out.png", ["/repo/gen/out.png"]],
    ["gdalwarp -t_srs EPSG:3857 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalwarp -te -180 -90 180 90 -tr 0.1 0.1 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalwarp -cutline gen/clip.geojson -crop_to_cutline gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdaldem hillshade gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdaldem color-relief gen/in.tif gen/colors.txt gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_contour -a elev -i 10 gen/in.tif gen/out.gpkg", ["/repo/gen/out.gpkg"]],
    ["gdal_grid -a invdist -txe 0 1 -tye 0 1 gen/in.geojson gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_rasterize -burn 1 -ts 100 100 gen/in.geojson gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_proximity gen/in.tif gen/out.tif -values 1", ["/repo/gen/out.tif"]],
    ["gdal_sieve -st 10 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_fillnodata -md 5 gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalattachpct gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate gen/in.tif /dev/stdout", []],
    ["gdal_translate -of XYZ gen/in.tif -", []],
    ["gdal_translate gen/in.tif /vsis3/bucket/out.tif", []],
    ["gdal_translate https://example.com/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_translate gen/in.tif $DEST", []],
    ["ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -f GeoJSON -t_srs EPSG:4326 -where 'pop > 1' gen/out.geojson gen/in.shp", ["/repo/gen/out.geojson"]],
    ["ogr2ogr -spat 0 0 1 1 -append gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr GPKG:gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -f PostgreSQL PG:dbname=geo gen/in.geojson", []],
    ["ogr2ogr -f PostgreSQL 'PG:host=db dbname=geo' gen/in.geojson", []],
    ["gdalbuildvrt gen/out.vrt gen/a.tif gen/b.tif", ["/repo/gen/out.vrt"]],
    ["gdalbuildvrt -te 0 0 1 1 -input_file_list gen/list.txt gen/out.vrt", ["/repo/gen/out.vrt"]],
    ["ogrtindex gen/index.shp gen/a.shp gen/b.shp", ["/repo/gen/index.shp"]],
    ["gdal_polygonize.py gen/in.tif gen/out.gpkg layer elev", ["/repo/gen/out.gpkg"]],
    ["python3 gdal_polygonize.py gen/in.tif gen/out.geojson", ["/repo/gen/out.geojson"]],
    ["gdaladdo -r average gen/in.tif 2 4 8", ["/repo/gen/in.tif"]],
    ["gdaladdo -ro gen/in.tif 2 4", ["/repo/gen/in.tif.ovr"]],
    ["gdaladdo -clean gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdal2tiles.py -z 0-5 gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles.py -e gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles.py -k gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles.py -n gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles.py -x gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles.py -eknx -p mercator -z 0-5 gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal2tiles -e gen/in.tif gen/tiles", ["/repo/gen/tiles"]],
    ["gdal_merge.py -o gen/out.tif gen/a.tif gen/b.tif", ["/repo/gen/out.tif"]],
    ["gdal_calc.py -A gen/a.tif -B gen/b.tif --calc='A+B' --outfile=gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal_retile.py -targetDir gen/tiles -ps 256 256 -tileIndex gen/index.shp gen/in.tif", ["/repo/gen/tiles", "/repo/gen/index.shp"]],
    ["gdalmanage copy gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage rename gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage delete gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdalmanage identify gen/in.tif", []],
    ["gdalmanage --constructor copy gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage --toString copy gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage -constructor copy gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdalmanage --hasOwnProperty delete gen/in.tif", ["/repo/gen/in.tif"]],
    ["osmium --constructor cat gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["pdal --toString translate gen/in.las gen/out.laz", ["/repo/gen/out.laz"]],
    ["gdal_translate --constructor gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["tippecanoe --constructor -o gen/out.mbtiles gen/in.geojson", ["/repo/gen/out.mbtiles"]],
    ["constructor gen/in.tif gen/out.tif", []],
    ["toString gen/in.tif", []],
    ["hasOwnProperty gen/in.tif", []],
    ["shptree gen/in.shp", ["/repo/gen/in.qix"]],
    ["gdalinfo gen/in.tif", []],
    ["ogrinfo -so gen/in.gpkg layer", []],
    ["gdalsrsinfo EPSG:4326", []],
    ["gdal raster convert gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal vector convert --format=GPKG gen/in.geojson gen/out.gpkg", ["/repo/gen/out.gpkg"]],
    ["gdal raster warp gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal mdim convert gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["gdal raster calc --output=gen/out.tif --calc='A+B'", ["/repo/gen/out.tif"]],
    ["gdal raster edit gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdal raster overview add gen/in.tif", ["/repo/gen/in.tif"]],
    ["gdal pipeline read gen/in.tif ! reproject --dst-crs=EPSG:3857 ! write gen/out.tif", ["/repo/gen/out.tif"]],
    ["gdal raster info gen/in.tif", []],
    ["gdal vector info gen/in.gpkg", []],
    ["gdal --version", []],
    ["osmium cat gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium extract -b 0,0,1,1 gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium extract -c gen/config.json -d gen/extracts gen/in.osm.pbf", ["/repo/gen/extracts"]],
    ["osmium merge gen/a.osm.pbf gen/b.osm.pbf --output=gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium sort gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium tags-filter gen/in.osm.pbf n/amenity -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium getid gen/in.osm.pbf n123 -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium add-locations-to-ways gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium export gen/in.osm.pbf -o gen/out.geojson", ["/repo/gen/out.geojson"]],
    ["osmium time-filter gen/in.osm.pbf 2020-01-01T00:00:00Z -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium renumber gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium apply-changes gen/in.osm.pbf gen/change.osc -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmium diff gen/a.osm.pbf gen/b.osm.pbf -o gen/out.osc", ["/repo/gen/out.osc"]],
    ["osmium fileinfo gen/in.osm.pbf", []],
    ["osmium show gen/in.osm.pbf", []],
    ["osmium check-refs gen/in.osm.pbf", []],
    ["osmconvert gen/in.osm.pbf -o=gen/out.o5m", ["/repo/gen/out.o5m"]],
    ["osmfilter gen/in.o5m --keep='amenity=' -o=gen/out.o5m", ["/repo/gen/out.o5m"]],
    ["osmupdate gen/old.osm.pbf gen/new.osm.pbf", ["/repo/gen/new.osm.pbf"]],
    ["osmosis --read-pbf file=gen/in.osm.pbf --write-xml file=gen/out.osm", ["/repo/gen/out.osm"]],
    ["osmosis --read-xml file=gen/in.osm --write-pbf file=gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["osmosis --read-pbf file=gen/in.osm.pbf --write-apidb host=db database=geo", []],
    ["osrm-extract -p gen/profile.lua gen/in.osm.pbf", ["/repo/gen/in.osrm"]],
    ["osrm-contract gen/in.osrm", ["/repo/gen/in.osrm"]],
    ["osrm-customize gen/in.osrm", ["/repo/gen/in.osrm"]],
    ["osrm-partition gen/in.osrm", ["/repo/gen/in.osrm"]],
    ["osrm-routed gen/in.osrm", []],
    ["tilemaker gen/in.osm.pbf --output gen/out.mbtiles --config gen/config.json --process gen/process.lua", ["/repo/gen/out.mbtiles"]],
    ["planetiler --area=monaco --output=gen/out.pmtiles", ["/repo/gen/out.pmtiles"]],
    ["planetiler --area=monaco --download", ["/repo/data/output.pmtiles"]],
    ["planetiler --help", []],
    ["tippecanoe -o gen/out.mbtiles -zg gen/in.geojson", ["/repo/gen/out.mbtiles"]],
    ["tippecanoe --output=gen/out.pmtiles -l roads gen/in.geojson", ["/repo/gen/out.pmtiles"]],
    ["tippecanoe -e gen/tiles gen/in.geojson", ["/repo/gen/tiles"]],
    ["tippecanoe --output-to-directory=gen/tiles gen/in.geojson", ["/repo/gen/tiles"]],
    ["tile-join -o gen/out.mbtiles gen/a.mbtiles gen/b.mbtiles", ["/repo/gen/out.mbtiles"]],
    ["mb-util gen/in.mbtiles gen/tiles", ["/repo/gen/tiles"]],
    ["pmtiles convert gen/in.mbtiles gen/out.pmtiles", ["/repo/gen/out.pmtiles"]],
    ["pmtiles extract gen/in.pmtiles gen/out.pmtiles --bbox=0,0,1,1", ["/repo/gen/out.pmtiles"]],
    ["pmtiles cluster gen/in.pmtiles", ["/repo/gen/in.pmtiles"]],
    ["pmtiles show gen/in.pmtiles", []],
    ["pmtiles verify gen/in.pmtiles", []],
    ["mapshaper gen/in.shp -simplify 10% -o gen/out.geojson", ["/repo/gen/out.geojson"]],
    ["mapshaper gen/in.geojson -o format=topojson gen/out.json", ["/repo/gen/out.json"]],
    ["mapshaper -i gen/in.geojson -o gen/out.shp", ["/repo/gen/out.shp"]],
    ["mapshaper gen/in.geojson -info", []],
    ["mapshaper gen/in.geojson -o -", []],
    ["geo2topo -o gen/out.json states=gen/in.geojson", ["/repo/gen/out.json"]],
    ["topoquantize -o gen/out.json 1e5 gen/in.json", ["/repo/gen/out.json"]],
    ["topomerge -o gen/out.json states=gen/in.json", ["/repo/gen/out.json"]],
    ["toposimplify -p 0.1 -o gen/out.json gen/in.json", ["/repo/gen/out.json"]],
    ["topo2geo states=gen/out.geojson gen/in.json", ["/repo/gen/out.geojson"]],
    ["pdal translate gen/in.las gen/out.laz", ["/repo/gen/out.laz"]],
    ["pdal merge gen/a.las gen/b.las gen/out.las", ["/repo/gen/out.las"]],
    ["pdal split gen/in.las gen/out_#.las --length 100", ["/repo/gen/out_#.las"]],
    ["pdal tile gen/in.las gen/tiles --length 100", ["/repo/gen/tiles"]],
    ["pdal ground gen/in.las gen/out.las", ["/repo/gen/out.las"]],
    ["pdal translate --writers.gdal.filename=gen/out.tif gen/in.las", ["/repo/gen/out.tif"]],
    ["pdal faux --output gen/out.las --mode random", ["/repo/gen/out.las"]],
    ["pdal info gen/in.las", []],
    ["pdal pipeline gen/pipeline.json", []],
    ["entwine build -i gen/in.las -o gen/ept", ["/repo/gen/ept"]],
    ["entwine info gen/ept", []],
    ["untwine --files gen/in.las --output_dir gen/ept", ["/repo/gen/ept"]],
    ["las2las -i gen/in.las -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasmerge -i gen/a.las -i gen/b.las -o gen/out.las", ["/repo/gen/out.las"]],
    ["laszip -i gen/in.las -o gen/out.laz", ["/repo/gen/out.laz"]],
    ["lasindex -i gen/in.las", ["/repo/gen/in.lax"]],
    ["lasinfo -i gen/in.las -o gen/report.txt", ["/repo/gen/report.txt"]],
    ["lasinfo -i gen/in.las", []],
    ["lastile -i gen/in.las -odir gen/tiles -tile_size 100", ["/repo/gen/tiles"]],
    ["lasground -i gen/in.las -odir gen/out -oext laz", ["/repo/gen/out"]],
    ["CloudCompare -SILENT -O gen/in.las -SAVE_CLOUDS FILE gen/out.las", ["/repo/gen/out.las"]],
    ["CloudCompare -O gen/in.obj -SAVE_MESHES FILE gen/out.ply", ["/repo/gen/out.ply"]],
    ["meshlabserver -i gen/in.obj -o gen/out.ply", ["/repo/gen/out.ply"]],
    ["assimp export gen/in.obj gen/out.gltf", ["/repo/gen/out.gltf"]],
    ["assimp info gen/in.obj", []],
    ["gltfpack -i gen/in.gltf -o gen/out.glb", ["/repo/gen/out.glb"]],
    ["gltf-pipeline -i gen/in.gltf -o gen/out.glb", ["/repo/gen/out.glb"]],
    ["obj2gltf -i gen/in.obj -o gen/out.glb", ["/repo/gen/out.glb"]],
    ["3d-tiles-tools convert -i gen/in.b3dm -o gen/out.glb", ["/repo/gen/out.glb"]],
    ["3d-tiles-tools merge -i gen/in -o gen/out", ["/repo/gen/out"]],
    ["cdo copy gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["cdo -O -remapbil,gen/grid.txt gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["cdo -O -selvar,temp -selyear,2020 gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["cdo merge gen/a.nc gen/b.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["cdo sinfo gen/in.nc", []],
    ["cdo showname gen/in.nc", []],
    ["ncks -v temp gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncks -o gen/out.nc gen/in.nc", ["/repo/gen/out.nc"]],
    ["ncks gen/in.nc", []],
    ["ncatted -O -a units,temp,o,c,K gen/in.nc", ["/repo/gen/in.nc"]],
    ["ncatted -a units,temp,o,c,K gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncrename -O -v temp,temperature gen/in.nc", ["/repo/gen/in.nc"]],
    ["ncap2 -O -s 'temp=temp+1' gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncwa -a lat gen/in.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncbo gen/a.nc gen/b.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["ncrcat gen/a.nc gen/b.nc gen/out.nc", ["/repo/gen/out.nc"]],
    ["wgrib2 gen/in.grb -grib gen/out.grb", ["/repo/gen/out.grb"]],
    ["wgrib2 gen/in.grb -csv gen/out.csv -netcdf gen/out.nc", ["/repo/gen/out.csv", "/repo/gen/out.nc"]],
    ["wgrib2 gen/in.grb -d 1 -V", []],
    ["grib_copy gen/in.grb gen/out.grb", ["/repo/gen/out.grb"]],
    ["grib_set -s centre=98 gen/in.grb gen/out.grb", ["/repo/gen/out.grb"]],
    ["bufr_copy gen/in.bufr gen/out.bufr", ["/repo/gen/out.bufr"]],
    ["grib_to_netcdf -o gen/out.nc gen/in.grb", ["/repo/gen/out.nc"]],
    ["h5repack gen/in.h5 gen/out.h5", ["/repo/gen/out.h5"]],
    ["h5repack -i gen/in.h5 -o gen/out.h5", ["/repo/gen/out.h5"]],
    ["h5copy -i gen/in.h5 -o gen/out.h5 -s /data -d /data", ["/repo/gen/out.h5"]],
    ["h5jam -i gen/in.h5 -u gen/ublock -o gen/out.h5", ["/repo/gen/out.h5"]],
    ["h5unjam -i gen/in.h5 -o gen/out.h5", ["/repo/gen/out.h5"]],
    ["ncgen -o gen/out.nc gen/in.cdl", ["/repo/gen/out.nc"]],
    ["ncdump -h gen/in.nc", []],
    ["h5dump gen/in.h5", []],
    ["qgis_process run native:buffer --INPUT=gen/in.geojson --OUTPUT=gen/out.geojson --DISTANCE=10", ["/repo/gen/out.geojson"]],
    ["qgis_process run native:buffer --INPUT=gen/in.geojson --OUTPUT=TEMPORARY_OUTPUT", []],
    ["qgis_process list", []],
    ["whitebox_tools -r=Buffer -i=gen/in.shp -o=gen/out.shp --wd=gen", ["/repo/gen/out.shp"]],
    ["whitebox_tools --run=FillDepressions --input=gen/in.tif --output=gen/out.tif", ["/repo/gen/out.tif"]],
    ["saga_cmd shapes_polygons 1 -INPUT gen/in.shp -OUTPUT gen/out.shp", ["/repo/gen/out.shp"]],
    ["r.out.gdal input=dem output=gen/out.tif format=GTiff", ["/repo/gen/out.tif"]],
    ["v.out.ogr input=roads output=gen/out.gpkg format=GPKG", ["/repo/gen/out.gpkg"]],
    ["grass gen/location --exec r.out.ascii input=dem output=gen/out.asc", ["/repo/gen/out.asc"]],
    ["pgsql2shp -f gen/out.shp -h db geo roads", ["/repo/gen/out.shp"]],
    ["shp2img -m gen/map.map -o gen/out.png", ["/repo/gen/out.png"]],
    ["pnpm exec tippecanoe -o gen/out.mbtiles gen/in.geojson", ["/repo/gen/out.mbtiles"]],
    ["npx mapshaper gen/in.geojson -o gen/out.json", ["/repo/gen/out.json"]],
    ["conda run -n geo gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["sudo ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["uvx --from osmium osmium cat gen/in.osm.pbf -o gen/out.osm.pbf", ["/repo/gen/out.osm.pbf"]],
    ["pnpm run gis", []],
    ["gdal_translate --help", []],
    ["osmium cat gen/in.osm.pbf -o gen/out.osm.pbf --dry-run", []],
    ["tippecanoe -o $DEST gen/in.geojson", []],
    ["cd gen && gdal_translate in.tif out.tif", ["/repo/gen/out.tif"]],
    ["env GDAL_DATA=/usr/share/gdal gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["env -u GDAL_DATA GDAL_DATA=/usr/share/gdal ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["sudo -u root gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["timeout 60 gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["timeout -k 5 60s ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["timeout --signal=TERM --kill-after=5 1m gdalwarp gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["timeout 60 sudo env GDAL_DATA=/usr/share/gdal gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["python3 -m osgeo_utils.gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["python3 -u -m osgeo_utils.samples.gdal_calc -A gen/a.tif --outfile=gen/out.tif", ["/repo/gen/out.tif"]],
    ["python3 -W ignore -m osgeo_utils.ogr2ogr gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["timeout 60 python3 -m osgeo_utils.gdal_translate gen/in.tif gen/out.tif", ["/repo/gen/out.tif"]],
    ["python3 -c 'print(1)' gen/out.tif", []],
    ["ogr2ogr -dim XY gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -mapFieldType Integer=String gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["ogr2ogr -somefutureopt somevalue gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["gdalbuildvrt -somefutureopt somevalue gen/out.vrt gen/a.tif", ["/repo/gen/out.vrt"]],
    ["ogr2ogr -append -overwrite -progress gen/out.gpkg gen/in.geojson", ["/repo/gen/out.gpkg"]],
    ["gdalbuildvrt -separate -tap gen/out.vrt gen/a.tif gen/b.tif", ["/repo/gen/out.vrt"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
