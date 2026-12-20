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

// Option spellings follow the tools' own documentation: SExtractor -CATALOG_NAME/-CHECKIMAGE_NAME
// (https://astromatic.github.io/sextractor/Param.html), SWarp -IMAGEOUT_NAME/-WEIGHTOUT_NAME
// (https://manpages.debian.org/testing/swarp/SWarp.1.en.html), solve-field --new-fits/--wcs/--axy
// (https://manpages.debian.org/bullseye/astrometry.net/solve-field.1.en.html), Montage mProject
// in.fits out.fits hdr.template (https://manpages.debian.org/bullseye/montage/mProject.1.en.html),
// STILTS tcopy in=/out= (https://www.star.bristol.ac.uk/mbt/stilts/sun256/tcopy-usage.html), fpack/funpack
// .fz beside the input and -O/-F/-S (https://manpages.debian.org/stretch/libcfitsio-bin/fpack.1.en.html),
// DS9 -save/-saveimage/-export (https://manpages.debian.org/bullseye/saods9/ds9.1.en.html), WSClean -name
// prefix and -saveweights (https://manpages.debian.org/testing/wsclean/wsclean.1.en.html), DP3 msin=/msout=
// (https://dp3.readthedocs.io/en/latest/index.html) and Imfit --save-params/--save-model with makeimage -o
// (https://www.mpe.mpg.de/~erwin/code/imfit/markdown/index.html).
describe("shellWrites astronomy tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file an astronomy or astrophysics tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["sex -CATALOG_NAME gen/cat.cat gen/in.fits", ["/repo/gen/cat.cat"]],
    ["sex -catalog_name gen/cat.cat -CHECKIMAGE_TYPE SEGMENTATION -CHECKIMAGE_NAME gen/seg.fits,gen/obj.fits gen/in.fits", ["/repo/gen/cat.cat", "/repo/gen/seg.fits", "/repo/gen/obj.fits"]],
    ["source-extractor -c gen/default.sex -CATALOG_NAME gen/cat.cat -PARAMETERS_NAME gen/default.param gen/in.fits", ["/repo/gen/cat.cat"]],
    ["sex gen/in.fits", ["/repo/test.cat"]],
    ["sex -c gen/default.sex gen/in.fits", []],
    ["sex -CATALOG_TYPE NONE -CATALOG_NAME gen/cat.cat gen/in.fits", []],
    ["sex -CATALOG_NAME gen/cat.cat -WRITE_XML Y -XML_NAME gen/sex.xml gen/in.fits", ["/repo/gen/cat.cat", "/repo/gen/sex.xml"]],
    ["sex -d", []],
    ["sex -DETECT_THRESH 1.5 -CATALOG_NAME gen/cat.cat gen/in.fits[1]", ["/repo/gen/cat.cat"]],
    ["SWarp gen/a.fits gen/b.fits -IMAGEOUT_NAME gen/coadd.fits -WEIGHT_TYPE MAP_WEIGHT -WEIGHTOUT_NAME gen/coadd.weight.fits", ["/repo/gen/coadd.fits", "/repo/gen/coadd.weight.fits"]],
    ["swarp gen/a.fits gen/b.fits", ["/repo/coadd.fits"]],
    ["swarp -c gen/default.swarp gen/a.fits", []],
    ["swarp gen/a.fits -IMAGEOUT_NAME gen/coadd.fits -WEIGHT_TYPE NONE -WEIGHTOUT_NAME gen/coadd.weight.fits", ["/repo/gen/coadd.fits"]],
    ["scamp gen/cat.cat", ["/repo/gen/cat.head"]],
    ["scamp gen/a.cat gen/b.cat -MERGEDOUTCAT_NAME gen/merged.cat -FULLOUTCAT_NAME gen/full.cat", ["/repo/gen/a.head", "/repo/gen/b.head", "/repo/gen/merged.cat", "/repo/gen/full.cat"]],
    ["scamp gen/cat.cat -HEADER_SUFFIX .ahead -CHECKPLOT_NAME gen/fwhm,gen/chi2 -CHECKPLOT_DEV PNG", ["/repo/gen/cat.ahead", "/repo/gen/fwhm.png", "/repo/gen/chi2.png"]],
    ["psfex gen/cat.cat", ["/repo/gen/cat.psf", "/repo/psfex.xml"]],
    ["psfex gen/cat.cat -PSF_DIR gen/psfs -CHECKIMAGE_TYPE CHI -CHECKIMAGE_NAME gen/chi.fits -WRITE_XML N", ["/repo/gen/psfs/cat.psf", "/repo/gen/chi.fits"]],
    ["weightwatcher gen/in.fits", ["/repo/gen/in.weight.fits"]],
    ["weightwatcher gen/in.fits -OUTWEIGHT_NAME gen/weight.fits", ["/repo/gen/weight.fits"]],
    ["stiff gen/in.fits -OUTFILE_NAME gen/out.tif", ["/repo/gen/out.tif"]],
    ["stiff gen/in.fits", ["/repo/stiff.tif"]],
    ["skymaker gen/cat.cat -IMAGE_NAME gen/sky.fits", ["/repo/gen/sky.fits"]],
    ["stuff -CATALOG_NAME gen/stars.cat", ["/repo/gen/stars.cat"]],
    ["stuff", ["/repo/stuff.cat"]],
    ["solve-field gen/in.fits", ["/repo/gen/in.axy", "/repo/gen/in.wcs", "/repo/gen/in.new", "/repo/gen/in.solved", "/repo/gen/in.match", "/repo/gen/in.corr", "/repo/gen/in.rdls", "/repo/gen/in-objs.png", "/repo/gen/in-indx.png", "/repo/gen/in-ngc.png"]],
    ["solve-field --no-plots --new-fits gen/solved.fits gen/in.fits", ["/repo/gen/in.axy", "/repo/gen/in.wcs", "/repo/gen/solved.fits", "/repo/gen/in.solved", "/repo/gen/in.match", "/repo/gen/in.corr", "/repo/gen/in.rdls"]],
    ["solve-field -o gen/field --no-plots gen/in.fits", ["/repo/gen/field.axy", "/repo/gen/field.wcs", "/repo/gen/field.new", "/repo/gen/field.solved", "/repo/gen/field.match", "/repo/gen/field.corr", "/repo/gen/field.rdls"]],
    ["solve-field -D gen/out --no-plots gen/in.fits", ["/repo/gen/out/in.axy", "/repo/gen/out/in.wcs", "/repo/gen/out/in.new", "/repo/gen/out/in.solved", "/repo/gen/out/in.match", "/repo/gen/out/in.corr", "/repo/gen/out/in.rdls"]],
    ["solve-field --just-augment gen/in.fits", ["/repo/gen/in.axy"]],
    ["solve-field --temp-axy --no-plots gen/in.fits", ["/repo/gen/in.wcs", "/repo/gen/in.new", "/repo/gen/in.solved", "/repo/gen/in.match", "/repo/gen/in.corr", "/repo/gen/in.rdls"]],
    ["solve-field --wcs none --new-fits none --no-plots --solved-in gen/in.solved --index-dir gen/index gen/in.fits", ["/repo/gen/in.axy", "/repo/gen/in.solved", "/repo/gen/in.match", "/repo/gen/in.corr", "/repo/gen/in.rdls"]],
    ["solve-field --scale-low 0.5 --scale-high 2 --scale-units arcsecperpix --no-plots -i gen/scamp.cat gen/in.fits", ["/repo/gen/in.axy", "/repo/gen/in.wcs", "/repo/gen/in.new", "/repo/gen/in.solved", "/repo/gen/in.match", "/repo/gen/in.corr", "/repo/gen/in.rdls", "/repo/gen/scamp.cat"]],
    ["image2xy -o gen/stars.axy gen/in.fits", ["/repo/gen/stars.axy"]],
    ["image2xy gen/in.fits", ["/repo/gen/in.axy"]],
    ["build-astrometry-index -i gen/stars.fits -o gen/index.fits", ["/repo/gen/index.fits"]],
    ["fit-wcs -c gen/in.corr -o gen/fit.wcs", ["/repo/gen/fit.wcs"]],
    ["new-wcs -i gen/in.fits -o gen/out.fits", ["/repo/gen/out.fits"]],
    ["wcs-xy2rd -w gen/in.wcs -i gen/xy.fits -o gen/rd.fits", ["/repo/gen/rd.fits"]],
    ["wcsinfo gen/in.wcs", []],
    ["mProject gen/in.fits gen/out.fits gen/template.hdr", ["/repo/gen/out.fits"]],
    ["mProject -s gen/status.txt -w gen/weight.fits gen/in.fits gen/out.fits gen/template.hdr", ["/repo/gen/out.fits", "/repo/gen/status.txt"]],
    ["mAdd gen/images.tbl gen/template.hdr gen/mosaic.fits", ["/repo/gen/mosaic.fits"]],
    ["mImgtbl gen/images gen/images.tbl", ["/repo/gen/images.tbl"]],
    ["mOverlaps gen/images.tbl gen/diffs.tbl", ["/repo/gen/diffs.tbl"]],
    ["mDiff gen/a.fits gen/b.fits gen/template.hdr gen/diff.fits", ["/repo/gen/diff.fits"]],
    ["mFitplane gen/diff.fits gen/fit.txt", ["/repo/gen/fit.txt"]],
    ["mConcatFit gen/fits.tbl gen/corrections.tbl", ["/repo/gen/corrections.tbl"]],
    ["mBgModel gen/images.tbl gen/fits.tbl gen/template.hdr gen/corrections.tbl", ["/repo/gen/corrections.tbl"]],
    ["mBackground gen/in.fits gen/out.fits gen/corrections.tbl", ["/repo/gen/out.fits"]],
    ["mViewer -gray gen/in.fits -out gen/view.png", ["/repo/gen/view.png"]],
    ["mShrink gen/in.fits gen/out.fits 2", ["/repo/gen/out.fits"]],
    ["mGetHdr gen/in.fits gen/in.hdr", ["/repo/gen/in.hdr"]],
    ["mCoord gen/in.fits 10 20", []],
    ["stilts tcopy in=gen/in.fits out=gen/out.csv", ["/repo/gen/out.csv"]],
    ["stilts tpipe in=gen/in.fits cmd=sort out=gen/out.fits", ["/repo/gen/out.fits"]],
    ["stilts tmatch2 in1=gen/a.fits in2=gen/b.fits out=gen/matched.fits matcher=sky params=2", ["/repo/gen/matched.fits"]],
    ["stilts plot2sky in=gen/in.fits out=gen/plot.png", ["/repo/gen/plot.png"]],
    ["stilts tcopy gen/in.fits gen/out.vot", ["/repo/gen/out.vot"]],
    ["stilts tcopy in=gen/in.fits out=-", []],
    ["stilts tcopy in=https://example.org/in.fits out=gen/out.csv", ["/repo/gen/out.csv"]],
    ["java -jar stilts.jar tcopy in=gen/in.fits out=gen/out.csv", ["/repo/gen/out.csv"]],
    ["topcat gen/in.fits", []],
    ["fpack gen/in.fits", ["/repo/gen/in.fits.fz"]],
    ["fpack -O gen/packed.fits gen/in.fits", ["/repo/gen/packed.fits"]],
    ["fpack -F gen/in.fits", ["/repo/gen/in.fits"]],
    ["fpack -S gen/in.fits", []],
    ["fpack -L gen/in.fits", []],
    ["funpack gen/in.fits.fz", ["/repo/gen/in.fits"]],
    ["funpack -P new- gen/in.fits.fz", ["/repo/gen/new-in.fits"]],
    ["fcopy gen/in.fits[1] gen/out.fits", ["/repo/gen/out.fits"]],
    ["fitscopy gen/in.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["fextract gen/in.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["fmerge gen/a.fits gen/b.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["fcalc gen/in.fits gen/out.fits expr", ["/repo/gen/out.fits"]],
    ["ftcopy gen/in.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["grppha gen/in.pha gen/out.pha", ["/repo/gen/out.pha"]],
    ["fappend gen/extra.fits gen/in.fits", ["/repo/gen/in.fits"]],
    ["fparkey gen/in.fits OBJECT M31", ["/repo/gen/in.fits"]],
    ["fdelkey gen/in.fits OBJECT", ["/repo/gen/in.fits"]],
    ["fthedit gen/in.fits OBJECT add M31", ["/repo/gen/in.fits"]],
    ["fchecksum gen/in.fits", []],
    ["fchecksum -u gen/in.fits", ["/repo/gen/in.fits"]],
    ["fitscheck gen/in.fits", []],
    ["fitscheck --fix gen/in.fits", ["/repo/gen/in.fits"]],
    ["arfgen outfile=gen/out.arf phafile=gen/in.pha", ["/repo/gen/out.arf"]],
    ["rmfgen outfile=gen/out.rmf", ["/repo/gen/out.rmf"]],
    ["fverify gen/in.fits", []],
    ["fitsdiff gen/a.fits gen/b.fits", []],
    ["fheader gen/in.fits", []],
    ["dmcopy gen/in.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["dmextract gen/in.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["dmimgfilt gen/in.fits gen/out.fits median", ["/repo/gen/out.fits"]],
    ["dmmerge gen/a.fits gen/b.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["dmpaste gen/in.fits gen/paste.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["dmimg2jpg gen/in.fits gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["dmhedit gen/in.fits filelist=none operation=add key=OBJECT value=M31", ["/repo/gen/in.fits"]],
    ["dmlist gen/in.fits blocks", []],
    ["dmstat gen/in.fits", []],
    ["sethead gen/in.fits OBJECT=M31", ["/repo/gen/in.fits"]],
    ["delwcs gen/in.fits", ["/repo/gen/in.fits"]],
    ["cphead gen/a.fits gen/b.fits", ["/repo/gen/b.fits"]],
    ["funimage gen/in.fits gen/out.fits", ["/repo/gen/out.fits"]],
    ["gethead gen/in.fits OBJECT", []],
    ["sky2xy gen/in.fits 10:00:00 +20:00:00", []],
    ["fits2ndf in=gen/in.fits out=gen/out.sdf", ["/repo/gen/out.sdf"]],
    ["ndf2fits in=gen/in.sdf out=gen/out.fits", ["/repo/gen/out.fits"]],
    ["wcsalign in=gen/a.sdf out=gen/b.sdf", ["/repo/gen/b.sdf"]],
    ["stats gen/in.sdf", []],
    ["invert vis=gen/in.uv map=gen/map beam=gen/beam", ["/repo/gen/map", "/repo/gen/beam"]],
    ["clean map=gen/map beam=gen/beam out=gen/model niters=100", ["/repo/gen/model"]],
    ["restor model=gen/model map=gen/map out=gen/restored", ["/repo/gen/restored"]],
    ["fits in=gen/in.fits out=gen/out.uv op=xyin", ["/repo/gen/out.uv"]],
    ["uvaver vis=gen/in.uv out=gen/out.uv", ["/repo/gen/out.uv"]],
    ["selfcal vis=gen/in.uv model=gen/model", ["/repo/gen/in.uv"]],
    ["mfcal vis=gen/in.uv", ["/repo/gen/in.uv"]],
    ["imstat in=gen/map", []],
    ["wsclean -size 1024 1024 -scale 10asec -name gen/img gen/in.ms", ["/repo/gen/img-dirty.fits", "/repo/gen/img-image.fits"]],
    ["wsclean -size 1024 1024 -scale 10asec gen/in.ms", ["/repo/wsclean-dirty.fits", "/repo/wsclean-image.fits"]],
    ["wsclean -niter 1000 -mgain 0.8 -name gen/img gen/in.ms", ["/repo/gen/img-dirty.fits", "/repo/gen/img-psf.fits", "/repo/gen/img-residual.fits", "/repo/gen/img-model.fits", "/repo/gen/img-image.fits"]],
    ["wsclean -no-dirty -saveweights -name gen/img gen/in.ms", ["/repo/gen/img-image.fits", "/repo/gen/img-weights.fits"]],
    ["wsclean -fits-mask gen/mask.fits -name gen/img gen/in.ms", ["/repo/gen/img-dirty.fits", "/repo/gen/img-image.fits"]],
    ["aoflagger -strategy gen/strategy.lua gen/in.ms", ["/repo/gen/in.ms"]],
    ["DP3 msin=gen/in.ms msout=gen/out.ms steps=[]", ["/repo/gen/out.ms"]],
    ["DP3 gen/pipeline.parset msin=gen/in.ms msout= steps=[flag]", ["/repo/gen/in.ms"]],
    ["makesourcedb in=gen/model.txt out=gen/model.sourcedb", ["/repo/gen/model.sourcedb"]],
    ["sofia gen/param.par output.directory=gen/out", ["/repo/gen/out"]],
    ["casa -c gen/script.py", []],
    ["imfit gen/in.fits -c gen/config.dat --sky=130.14", ["/repo/bestfit_parameters_imfit.dat"]],
    ["imfit gen/in.fits -c gen/config.dat --save-params=gen/best.dat --save-model=gen/model.fits --save-residual=gen/resid.fits", ["/repo/gen/best.dat", "/repo/gen/model.fits", "/repo/gen/resid.fits"]],
    ["makeimage gen/best.dat --refimage=gen/in.fits", ["/repo/model.fits"]],
    ["makeimage gen/best.dat -o gen/model.fits", ["/repo/gen/model.fits"]],
    ["makeimage gen/best.dat --nosave", []],
    ["imfit-mcmc gen/in.fits -c gen/config.dat --chain-output=gen/chain.dat", ["/repo/gen/chain.dat"]],
    ["cloudy -r gen/model", ["/repo/gen/model.out"]],
    ["esorex --output-dir=gen/products gen/recipe.sof", ["/repo/gen/products"]],
    ["galfit gen/feedme", []],
    ["astcrop gen/in.fits --hdu=1 -o gen/out.fits", ["/repo/gen/out.fits"]],
    ["astarithmetic gen/a.fits gen/b.fits -o gen/out.fits", ["/repo/gen/out.fits"]],
    ["astmkcatalog gen/in.fits -o gen/cat.fits", ["/repo/gen/cat.fits"]],
    ["astfits gen/in.fits --keyword=OBJECT", []],
    ["astfits gen/in.fits --update=OBJECT,M31", ["/repo/gen/in.fits"]],
    ["synfast almfile=gen/alm.fits outfile=gen/map.fits", ["/repo/gen/map.fits"]],
    ["anafast infile=gen/map.fits outfile=gen/alm.fits", ["/repo/gen/alm.fits"]],
    ["snapadd gen/a.snap gen/b.snap gen/out.snap", ["/repo/gen/out.snap"]],
    ["ds9 gen/in.fits -saveimage png gen/out.png -exit", ["/repo/gen/out.png"]],
    ["ds9 gen/in.fits -save gen/out.fits -exit", ["/repo/gen/out.fits"]],
    ["ds9 gen/in.fits -export png gen/out.png -exit", ["/repo/gen/out.png"]],
    ["ds9 gen/in.fits -region save gen/regions.reg -exit", ["/repo/gen/regions.reg"]],
    ["ds9 gen/in.fits -backup gen/backup.bck -exit", ["/repo/gen/backup.bck"]],
    ["ds9 gen/in.fits -zoom to fit", []],
    ["xvfb-run -a -e gen/xvfb.log ds9 gen/in.fits -saveimage gen/out.png -exit", ["/repo/gen/xvfb.log", "/repo/gen/out.png"]],
    ["gaia gen/in.fits", []],
    ["cl gen/script.cl", []],
    ["conda run -n astro sex -CATALOG_NAME gen/cat.cat gen/in.fits", ["/repo/gen/cat.cat"]],
    ["timeout 600 wsclean -name gen/img gen/in.ms", ["/repo/gen/img-dirty.fits", "/repo/gen/img-image.fits"]],
    ["python3 solve-field.py --no-plots gen/in.fits", ["/repo/gen/in.axy", "/repo/gen/in.wcs", "/repo/gen/in.new", "/repo/gen/in.solved", "/repo/gen/in.match", "/repo/gen/in.corr", "/repo/gen/in.rdls"]],
    ["pnpm run astro", []],
    ["sex --dry-run -CATALOG_NAME gen/cat.cat gen/in.fits", []],
    ["sex --help", []],
    ["stilts tcopy -help", []],
    ["constructor -CATALOG_NAME gen/cat.cat gen/in.fits", []],
    ["toString gen/in.fits gen/out.fits", []],
    ["__proto__ gen/in.fits", []],
    ["hasOwnProperty gen/in.fits", []],
    ["sex --constructor gen/cat.cat gen/in.fits", ["/repo/test.cat"]],
    ["sex --toString gen/cat.cat -CATALOG_NAME gen/real.cat gen/in.fits", ["/repo/gen/real.cat"]],
    ["image2xy --__proto__ gen/x.axy -o gen/stars.axy gen/in.fits", ["/repo/gen/stars.axy"]],
    ["sex -CATALOG_NAME $DEST gen/in.fits", []],
    ["sex -CATALOG_NAME https://example.org/cat.cat gen/in.fits", []],
    ["fcopy gen/in.fits -", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
