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

// Option spellings follow the tools' own documentation: dcm2niix -o output directory and -f filename pattern
// (https://manpages.debian.org/bookworm/dcm2niix/dcm2niix.1.en.html), FSL flirt -in/-ref/-out/-omat and
// topup/eddy --imain/--out/--iout (https://fsl.fmrib.ox.ac.uk/fsl/docs/registration/flirt/user_guide.html and
// https://fsl.fmrib.ox.ac.uk/fsl/docs/diffusion/eddy/users_guide/index.html), FreeSurfer recon-all -s/-sd and
// mri_synthseg --i/--o (https://www.freesurfer.net/fswiki/recon-all and https://www.freesurfer.net/fswiki/SynthSeg),
// ANTs antsRegistration -o [prefix,warped] and N4BiasFieldCorrection -i/-o
// (https://manpages.debian.org/unstable/ants/antsRegistration.1.en.html), AFNI 3dcalc -a/-expr/-prefix and
// 3dvolreg -prefix/-1Dfile (http://afni.nimh.nih.gov/pub/dist/doc/program_help/3dcalc.html and
// https://afni.nimh.nih.gov/afni/doc/help/3dvolreg.html), MRtrix mrconvert/dwi2mask/tckgen input/output operands
// (https://userdocs.mrtrix.org/en/3.0_rc1/reference/commands/mrconvert.html), DCMTK dcmodify in-place files and
// img2dcm input/output (https://man.archlinux.org/man/dcmodify.1.en.txt and
// https://man.archlinux.org/man/img2dcm.1.en.txt) and nnUNetv2_predict -i/-o input/output folders.
describe("shellWrites medical-imaging tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a medical-imaging tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["dcm2niix -o gen/nifti -f %p_%s dicom/sub-01", ["/repo/gen/nifti"]],
    ["dcm2niix -z y dicom/sub-01", ["/repo/dicom/sub-01"]],
    ["dcm2niix -o https://example.com/nifti dicom/sub-01", []],
    ["dicom2nifti dicom/sub-01 gen/nifti/sub-01", ["/repo/gen/nifti/sub-01"]],
    ["dcm2bids -d dicom/sub-01 -p 01 -c config.json -o gen/bids", ["/repo/gen/bids"]],
    ["heudiconv -d dicom/{subject} -s 01 -f heuristic.py -c dcm2niix -o gen/bids -b", ["/repo/gen/bids"]],
    ["dcmodify -i '(0010,0010)=Anonymous' -nb gen/scan.dcm", ["/repo/gen/scan.dcm"]],
    ["dcmtk dcmodify -m '(0010,0020)=01' gen/a.dcm gen/b.dcm", ["/repo/gen/a.dcm", "/repo/gen/b.dcm"]],
    ["gdcmanon dicom/scan.dcm gen/anon.dcm", ["/repo/gen/anon.dcm"]],
    ["gdcmconv dicom/scan.dcm gen/scan.dcm", ["/repo/gen/scan.dcm"]],
    ["dcm2pnm dicom/scan.dcm gen/scan.png", ["/repo/gen/scan.png"]],
    ["dcm2pnm dicom/scan.dcm", []],
    ["img2dcm image.jpg gen/scan.dcm", ["/repo/gen/scan.dcm"]],
    ["pdf2dcm report.pdf gen/report.dcm", ["/repo/gen/report.dcm"]],
    ["dcm2xml dicom/scan.dcm gen/scan.xml", ["/repo/gen/scan.xml"]],
    ["storescp -od gen/received 11112", ["/repo/gen/received"]],
    ["getscu -od gen/received -aet LOCAL -aec PACS pacs.example.com 104 query.dcm", ["/repo/gen/received"]],
    ["storescu -aet LOCAL -aec PACS pacs.example.com 104 dicom/scan.dcm", []],
    ["findscu -aet LOCAL -aec PACS pacs.example.com 104 query.dcm", []],
    ["dcmdump dicom/scan.dcm", []],
    ["fmriprep bids gen/derivatives participant --participant-label 01 --fs-license-file license.txt", ["/repo/gen/derivatives"]],
    ["mriqc bids gen/mriqc participant --participant-label 01", ["/repo/gen/mriqc"]],
    ["xcp_d gen/fmriprep gen/xcp participant --participant-label 01", ["/repo/gen/xcp"]],
    ["qsiprep bids gen/qsiprep participant --fs-license-file license.txt", ["/repo/gen/qsiprep"]],
    ["nibabies bids gen/nibabies participant --age-months 12", ["/repo/gen/nibabies"]],
    ["bet gen/t1.nii.gz gen/t1_brain.nii.gz -f 0.5 -m", ["/repo/gen/t1_brain.nii.gz"]],
    ["bet gen/t1.nii.gz gen/t1_brain.nii.gz -c 90 100 80", ["/repo/gen/t1_brain.nii.gz"]],
    ["fast gen/t1_brain.nii.gz", ["/repo/gen/t1_brain_seg.nii.gz"]],
    ["fast -o gen/fast/t1 gen/t1_brain.nii.gz", ["/repo/gen/fast/t1_seg.nii.gz"]],
    ["run_first_all -i gen/t1.nii.gz -o gen/first/sub-01", ["/repo/gen/first/sub-01"]],
    ["flirt -in gen/func.nii.gz -ref gen/t1.nii.gz -out gen/func2t1.nii.gz -omat gen/func2t1.mat -dof 6", ["/repo/gen/func2t1.nii.gz", "/repo/gen/func2t1.mat"]],
    ["fnirt --in=gen/t1.nii.gz --ref=template.nii.gz --cout=gen/warp.nii.gz --iout=gen/t1_warped.nii.gz", ["/repo/gen/warp.nii.gz", "/repo/gen/t1_warped.nii.gz"]],
    ["applywarp --in=gen/func.nii.gz --ref=template.nii.gz --warp=gen/warp.nii.gz --out=gen/func_warped.nii.gz", ["/repo/gen/func_warped.nii.gz"]],
    ["convertwarp --ref=template.nii.gz --warp1=gen/warp1.nii.gz --warp2=gen/warp2.nii.gz --out=gen/warp.nii.gz", ["/repo/gen/warp.nii.gz"]],
    ["invwarp --ref=gen/t1.nii.gz --warp=gen/warp.nii.gz --out=gen/invwarp.nii.gz", ["/repo/gen/invwarp.nii.gz"]],
    ["fugue -i gen/phase.nii.gz --savefmap=gen/fmap.nii.gz --dwell=0.0005", ["/repo/gen/fmap.nii.gz"]],
    ["prelude -p gen/phase.nii.gz -m gen/magnitude.nii.gz -o gen/unwrapped.nii.gz", ["/repo/gen/unwrapped.nii.gz"]],
    ["topup --imain=gen/b0.nii.gz --datain=acqparams.txt --config=b02b0.cnf --out=gen/topup --iout=gen/hifi_b0.nii.gz", ["/repo/gen/topup", "/repo/gen/hifi_b0.nii.gz"]],
    ["applytopup --imain=gen/dwi.nii.gz --inindex=1 --datain=acqparams.txt --topup=gen/topup --method=jac --out=gen/dwi_corrected.nii.gz", ["/repo/gen/dwi_corrected.nii.gz"]],
    ["eddy --imain=gen/dwi.nii.gz --mask=gen/mask.nii.gz --acqp=acqparams.txt --index=index.txt --bvecs=bvecs --bvals=bvals --topup=gen/topup --out=gen/eddy_corrected", ["/repo/gen/eddy_corrected"]],
    ["dtifit -k gen/dwi.nii.gz -o gen/dti -m gen/mask.nii.gz -r bvecs -b bvals", ["/repo/gen/dti"]],
    ["bedpostx gen/dwi.bedpostx_input", ["/repo/gen/dwi.bedpostx_input.bedpostX"]],
    ["probtrackx2 --samples=gen/merged --seed=gen/seed.nii.gz --mask=gen/mask.nii.gz --dir=gen/probtrack --out=fdt_paths", ["/repo/fdt_paths", "/repo/gen/probtrack"]],
    ["melodic -i gen/func.nii.gz -o gen/melodic.ica --mask=gen/mask.nii.gz --report", ["/repo/gen/melodic.ica"]],
    ["randomise -i gen/cope.nii.gz -o gen/randomise -d design.mat -m gen/mask.nii.gz -n 5000", ["/repo/gen/randomise"]],
    ["palm -i gen/cope.nii.gz -o gen/palm -d design.csv -m gen/mask.nii.gz -n 5000", ["/repo/gen/palm"]],
    ["cluster --in=gen/zstat.nii.gz --thresh=3.1 --oindex=gen/cluster_index.nii.gz --olmax=gen/lmax.txt", ["/repo/gen/cluster_index.nii.gz", "/repo/gen/lmax.txt"]],
    ["fsl_glm -i gen/func.nii.gz -d design.mat -o gen/glm --out_cope=gen/cope.nii.gz", ["/repo/gen/glm", "/repo/gen/cope.nii.gz"]],
    ["film_gls --rn=gen/film.feat gen/func.nii.gz design.mat 5", ["/repo/gen/film.feat"]],
    ["flameo --ld=gen/flameo --co=gen/cope.nii.gz --vc=gen/varcope.nii.gz --dm=design.mat --mask=gen/mask.nii.gz", ["/repo/gen/flameo"]],
    ["fsl_anat -i gen/t1.nii.gz -o gen/t1.anat", ["/repo/gen/t1.anat"]],
    ["slicetimer -i gen/func.nii.gz -o gen/func_st.nii.gz -r 2 --odd", ["/repo/gen/func_st.nii.gz"]],
    ["mcflirt -in gen/func.nii.gz -out gen/func_mcf.nii.gz -plots", ["/repo/gen/func_mcf.nii.gz"]],
    ["susan gen/t1.nii.gz 100 3 3 1 0 gen/t1_susan.nii.gz", ["/repo/gen/t1_susan.nii.gz"]],
    ["fslmaths gen/t1.nii.gz -add gen/t2.nii.gz gen/sum.nii.gz", ["/repo/gen/sum.nii.gz"]],
    ["fslmaths gen/func.nii.gz -Tmean gen/func_mean.nii.gz", ["/repo/gen/func_mean.nii.gz"]],
    ["fslmerge -t gen/merged.nii.gz gen/vol1.nii.gz gen/vol2.nii.gz", ["/repo/gen/merged.nii.gz"]],
    ["fslsplit gen/func.nii.gz gen/vol -t", ["/repo/gen/vol"]],
    ["fslroi gen/dwi.nii.gz gen/b0.nii.gz 0 1", ["/repo/gen/b0.nii.gz"]],
    ["fslswapdim gen/t1.nii.gz -x y z gen/t1_swapped.nii.gz", ["/repo/gen/t1_swapped.nii.gz"]],
    ["fslreorient2std gen/t1.nii.gz gen/t1_std.nii.gz", ["/repo/gen/t1_std.nii.gz"]],
    ["fslcpgeom gen/t1.nii.gz gen/func.nii.gz", ["/repo/gen/func.nii.gz"]],
    ["fslchpixdim gen/t1.nii.gz 1 1 1", ["/repo/gen/t1.nii.gz"]],
    ["fslorient -setorient LAS gen/t1.nii.gz", ["/repo/gen/t1.nii.gz"]],
    ["fslmeants -i gen/func.nii.gz -m gen/mask.nii.gz -o gen/timeseries.txt", ["/repo/gen/timeseries.txt"]],
    ["slices gen/t1.nii.gz gen/t1.png", ["/repo/gen/t1.png"]],
    ["Text2Vest design.txt gen/design.mat", ["/repo/gen/design.mat"]],
    ["design_ttest2 gen/design 10 10", ["/repo/gen/design"]],
    ["imcp gen/t1.nii.gz gen/t1_copy.nii.gz", ["/repo/gen/t1_copy.nii.gz"]],
    ["feat design.fsf", []],
    ["fsleyes gen/t1.nii.gz", []],
    ["fslstats gen/t1.nii.gz -M", []],
    ["fslval gen/t1.nii.gz dim1", []],
    ["recon-all -i gen/t1.nii.gz -s sub-01 -sd gen/subjects -all", ["/repo/gen/subjects/sub-01"]],
    ["recon-all -subjid sub-01 -all", ["/repo/sub-01"]],
    ["recon-all-clinical.sh --i gen/t1.nii.gz --o gen/clinical", ["/repo/gen/clinical"]],
    ["mri_convert gen/t1.nii.gz gen/001.mgz", ["/repo/gen/001.mgz"]],
    ["mri_convert --out_orientation RAS gen/t1.nii.gz gen/t1_ras.nii.gz", ["/repo/gen/t1_ras.nii.gz"]],
    ["mri_binarize --i gen/aseg.mgz --match 17 53 --o gen/hippocampus.mgz", ["/repo/gen/hippocampus.mgz"]],
    ["mri_segstats --seg gen/aseg.mgz --sum gen/aseg.stats --ctab ctab.txt", ["/repo/gen/aseg.stats"]],
    ["mri_vol2vol --mov gen/func.nii.gz --targ gen/t1.mgz --reg register.dat --o gen/func2t1.nii.gz", ["/repo/gen/func2t1.nii.gz"]],
    ["mri_surf2surf --srcsubject fsaverage --trgsubject sub-01 --hemi lh --sval gen/thickness.mgh --tval gen/thickness_sub.mgh", ["/repo/gen/thickness_sub.mgh"]],
    ["mri_annotation2label --subject sub-01 --hemi lh --annotation aparc --outdir gen/labels", ["/repo/gen/labels"]],
    ["mri_aparc2aseg --s sub-01 --o gen/aparc+aseg.mgz", ["/repo/gen/aparc+aseg.mgz"]],
    ["mri_mask gen/t1.mgz gen/mask.mgz gen/t1_masked.mgz", ["/repo/gen/t1_masked.mgz"]],
    ["mri_watershed gen/t1.mgz gen/brainmask.mgz", ["/repo/gen/brainmask.mgz"]],
    ["mri_normalize gen/orig.mgz gen/norm.mgz", ["/repo/gen/norm.mgz"]],
    ["mri_robust_template --mov gen/001.mgz gen/002.mgz --average 1 --template gen/rawavg.mgz --satit", ["/repo/gen/rawavg.mgz"]],
    ["mri_robust_register --mov gen/func.nii.gz --dst gen/t1.mgz --lta gen/func2t1.lta --mapmov gen/func2t1.nii.gz", ["/repo/gen/func2t1.lta", "/repo/gen/func2t1.nii.gz"]],
    ["mri_ca_label gen/norm.mgz transforms/talairach.m3z atlas.gca gen/aseg.mgz", ["/repo/gen/aseg.mgz"]],
    ["mri_cc -aseg gen/aseg.mgz -o gen/aseg_cc.mgz sub-01", ["/repo/gen/aseg_cc.mgz"]],
    ["mri_segment gen/brain.mgz gen/wm.seg.mgz", ["/repo/gen/wm.seg.mgz"]],
    ["mri_synthseg --i gen/t1.nii.gz --o gen/seg.nii.gz --parc --vol gen/volumes.csv --qc gen/qc.csv", ["/repo/gen/seg.nii.gz", "/repo/gen/volumes.csv", "/repo/gen/qc.csv"]],
    ["mri_synthstrip -i gen/t1.nii.gz -o gen/t1_stripped.nii.gz -m gen/mask.nii.gz", ["/repo/gen/t1_stripped.nii.gz", "/repo/gen/mask.nii.gz"]],
    ["asegstats2table --subjects sub-01 sub-02 --meas volume --tablefile gen/aseg.csv", ["/repo/gen/aseg.csv"]],
    ["aparcstats2table --subjects sub-01 --hemi lh --meas thickness -t gen/aparc.csv", ["/repo/gen/aparc.csv"]],
    ["mris_anatomical_stats -f gen/lh.stats sub-01 lh", ["/repo/gen/lh.stats"]],
    ["mri_glmfit --y gen/thickness.mgh --X design.mat --glmdir gen/glm", ["/repo/gen/glm"]],
    ["mris_preproc --fsgd design.fsgd --target fsaverage --hemi lh --out gen/thickness.mgh", ["/repo/gen/thickness.mgh"]],
    ["freeview gen/t1.mgz", []],
    ["antsRegistration -d 3 -r gen/fixed.nii.gz -m gen/moving.nii.gz -o [gen/reg,gen/warped.nii.gz,gen/inverse.nii.gz]", ["/repo/gen/reg", "/repo/gen/warped.nii.gz", "/repo/gen/inverse.nii.gz"]],
    ["antsApplyTransforms -d 3 -i gen/moving.nii.gz -r gen/fixed.nii.gz -t gen/reg1Warp.nii.gz -o gen/warped.nii.gz", ["/repo/gen/warped.nii.gz"]],
    ["antsApplyTransformsToPoints -d 3 -i points.csv -o gen/points_warped.csv -t gen/reg0GenericAffine.mat", ["/repo/gen/points_warped.csv"]],
    ["N4BiasFieldCorrection -d 3 -i gen/t1.nii.gz -x gen/mask.nii.gz -o [gen/t1_n4.nii.gz,gen/bias.nii.gz]", ["/repo/gen/t1_n4.nii.gz", "/repo/gen/bias.nii.gz"]],
    ["DenoiseImage -d 3 -i gen/t1.nii.gz -o gen/t1_denoised.nii.gz", ["/repo/gen/t1_denoised.nii.gz"]],
    ["Atropos -d 3 -a gen/t1.nii.gz -x gen/mask.nii.gz -i KMeans[3] -o [gen/seg.nii.gz,gen/posterior%d.nii.gz]", ["/repo/gen/seg.nii.gz", "/repo/gen/posterior%d.nii.gz"]],
    ["KellyKapowski -d 3 -s gen/seg.nii.gz -g gen/gm.nii.gz -w gen/wm.nii.gz -c gen/csf.nii.gz -o gen/thickness.nii.gz", ["/repo/gen/thickness.nii.gz"]],
    ["antsRegistrationSyN.sh -d 3 -f gen/fixed.nii.gz -m gen/moving.nii.gz -o gen/reg -t s", ["/repo/gen/reg"]],
    ["antsBrainExtraction.sh -d 3 -a gen/t1.nii.gz -e template.nii.gz -m template_mask.nii.gz -o gen/brain", ["/repo/gen/brain"]],
    ["antsCorticalThickness.sh -d 3 -a gen/t1.nii.gz -e template.nii.gz -t template_seg.nii.gz -p priors%d.nii.gz -m template_mask.nii.gz -o gen/thickness", ["/repo/gen/thickness"]],
    ["ThresholdImage 3 gen/t1.nii.gz gen/mask.nii.gz 0.5 1", ["/repo/gen/mask.nii.gz"]],
    ["ImageMath 3 gen/sum.nii.gz + gen/a.nii.gz gen/b.nii.gz", ["/repo/gen/sum.nii.gz"]],
    ["ConvertImage 3 gen/t1.nii.gz gen/t1.nrrd", ["/repo/gen/t1.nrrd"]],
    ["ResampleImage 3 gen/t1.nii.gz gen/t1_1mm.nii.gz 1x1x1", ["/repo/gen/t1_1mm.nii.gz"]],
    ["AverageImages 3 gen/average.nii.gz 1 gen/a.nii.gz gen/b.nii.gz", ["/repo/gen/average.nii.gz"]],
    ["SmoothImage 3 gen/t1.nii.gz 2 gen/t1_smooth.nii.gz", ["/repo/gen/t1_smooth.nii.gz"]],
    ["PrintHeader gen/t1.nii.gz", []],
    ["elastix -f gen/fixed.nii.gz -m gen/moving.nii.gz -out gen/elastix -p parameters.txt", ["/repo/gen/elastix"]],
    ["transformix -in gen/moving.nii.gz -out gen/transformix -tp gen/TransformParameters.0.txt", ["/repo/gen/transformix"]],
    ["c3d gen/t1.nii.gz -threshold 0.5 1 0 1 -o gen/mask.nii.gz", ["/repo/gen/mask.nii.gz"]],
    ["plastimatch convert --input dicom/sub-01 --output-img gen/ct.nii.gz --output-ss-img gen/structures.nii.gz", ["/repo/gen/ct.nii.gz", "/repo/gen/structures.nii.gz"]],
    ["plastimatch warp --input gen/ct.nii.gz --xf gen/warp.nrrd --output-img gen/ct_warped.nii.gz", ["/repo/gen/ct_warped.nii.gz"]],
    ["plastimatch dose --input gen/plan.dcm --output-dose gen/dose.nii.gz", ["/repo/gen/dose.nii.gz"]],
    ["3dcalc -a gen/func.nii.gz -expr 'a*2' -prefix gen/func_scaled", ["/repo/gen/func_scaled"]],
    ["3dcalc -a gen/func.nii.gz -expr a -prefix NULL", []],
    ["3dTstat -prefix gen/func_mean gen/func.nii.gz", ["/repo/gen/func_mean"]],
    ["3dvolreg -base 0 -prefix gen/func_volreg -1Dfile gen/motion.1D gen/func.nii.gz", ["/repo/gen/func_volreg", "/repo/gen/motion.1D"]],
    ["3dAllineate -base gen/t1.nii.gz -input gen/func.nii.gz -prefix gen/func_aligned", ["/repo/gen/func_aligned"]],
    ["3dSkullStrip -input gen/t1.nii.gz -prefix gen/t1_stripped", ["/repo/gen/t1_stripped"]],
    ["3dresample -input gen/t1.nii.gz -prefix gen/t1_resampled -dxyz 1 1 1", ["/repo/gen/t1_resampled"]],
    ["3dmerge -prefix gen/func_blur -1blur_fwhm 6 gen/func.nii.gz", ["/repo/gen/func_blur"]],
    ["3dDeconvolve -input gen/func.nii.gz -stim_times 1 stim.txt -bucket gen/stats", ["/repo/gen/stats"]],
    ["3dttest++ -setA gen/a.nii.gz -setB gen/b.nii.gz -prefix gen/ttest", ["/repo/gen/ttest"]],
    ["3dClusterize -inset gen/stats.nii.gz -ithr 1 -idat 0 -NN 1 -clust_nvox 40 -pref_map gen/cluster_map -pref_dat gen/cluster_dat", ["/repo/gen/cluster_map", "/repo/gen/cluster_dat"]],
    ["3dcopy gen/t1.nii.gz gen/t1_copy", ["/repo/gen/t1_copy"]],
    ["3drefit -view tlrc gen/t1.nii.gz", ["/repo/gen/t1.nii.gz"]],
    ["afni_proc.py -subj_id sub-01 -dsets gen/func.nii.gz -copy_anat gen/t1.nii.gz -out_dir gen/sub-01.results", ["/repo/gen/sub-01.results"]],
    ["@SSwarper -input gen/t1.nii.gz -subid sub-01 -odir gen/sswarper", ["/repo/gen/sswarper"]],
    ["SurfSmooth -surf_A gen/lh.smoothwm -input gen/thickness.gii -out gen/thickness_smooth.gii -fwhm 5", ["/repo/gen/thickness_smooth.gii"]],
    ["ConvertSurface -i gen/lh.white -o gen/lh.white.gii", ["/repo/gen/lh.white.gii"]],
    ["3dinfo gen/t1.nii.gz", []],
    ["3dROIstats -mask gen/mask.nii.gz gen/func.nii.gz", []],
    ["afni gen/t1.nii.gz", []],
    ["mrconvert dicom/sub-01 gen/dwi.mif", ["/repo/gen/dwi.mif"]],
    ["mrconvert gen/dwi.nii.gz gen/dwi.mif -fslgrad bvecs bvals -export_grad_mrtrix gen/grad.txt", ["/repo/gen/dwi.mif", "/repo/gen/grad.txt"]],
    ["dwidenoise gen/dwi.mif gen/dwi_denoised.mif", ["/repo/gen/dwi_denoised.mif"]],
    ["mrdegibbs gen/dwi.mif gen/dwi_unringed.mif", ["/repo/gen/dwi_unringed.mif"]],
    ["dwi2mask gen/dwi.mif gen/mask.mif", ["/repo/gen/mask.mif"]],
    ["dwi2response dhollander gen/dwi.mif gen/response_wm.txt gen/response_gm.txt gen/response_csf.txt", ["/repo/gen/response_wm.txt", "/repo/gen/response_gm.txt", "/repo/gen/response_csf.txt"]],
    ["dwi2fod msmt_csd gen/dwi.mif gen/response_wm.txt gen/fod_wm.mif gen/response_gm.txt gen/fod_gm.mif", ["/repo/gen/fod_wm.mif", "/repo/gen/fod_gm.mif"]],
    ["dwi2tensor gen/dwi.mif gen/tensor.mif", ["/repo/gen/tensor.mif"]],
    ["tensor2metric gen/tensor.mif -fa gen/fa.mif -adc gen/adc.mif -mask gen/mask.mif", ["/repo/gen/fa.mif", "/repo/gen/adc.mif"]],
    ["tckgen gen/fod_wm.mif gen/tracks.tck -seed_image gen/mask.mif -select 100000 -cutoff 0.07", ["/repo/gen/tracks.tck"]],
    ["tckedit gen/tracks.tck gen/tracks_small.tck -number 1000", ["/repo/gen/tracks_small.tck"]],
    ["tckmap gen/tracks.tck gen/tdi.mif", ["/repo/gen/tdi.mif"]],
    ["tcksift2 gen/tracks.tck gen/fod_wm.mif gen/weights.txt", ["/repo/gen/weights.txt"]],
    ["tck2connectome gen/tracks.tck gen/nodes.mif gen/connectome.csv", ["/repo/gen/connectome.csv"]],
    ["5ttgen fsl gen/t1.nii.gz gen/5tt.mif", ["/repo/gen/5tt.mif"]],
    ["labelconvert gen/aparc.mif lut.txt mrtrix_lut.txt gen/nodes.mif", ["/repo/gen/nodes.mif"]],
    ["mrmath gen/a.mif gen/b.mif mean gen/mean.mif", ["/repo/gen/mean.mif"]],
    ["population_template gen/fods gen/template.mif -mask_dir gen/masks", ["/repo/gen/template.mif"]],
    ["mrinfo gen/dwi.mif", []],
    ["mrstats gen/fa.mif -mask gen/mask.mif", []],
    ["mrview gen/t1.nii.gz", []],
    ["nnUNetv2_predict -i gen/images -o gen/predictions -d 3 -c 3d_fullres -f all", ["/repo/gen/predictions"]],
    ["TotalSegmentator -i gen/ct.nii.gz -o gen/segmentations --task total", ["/repo/gen/segmentations"]],
    ["hd-bet -i gen/t1.nii.gz -o gen/t1_brain.nii.gz -device cpu", ["/repo/gen/t1_brain.nii.gz"]],
    ["pyradiomics gen/ct.nii.gz gen/mask.nii.gz -o gen/features.csv --param params.yaml", ["/repo/gen/features.csv"]],
    ["bfconvert slide.svs gen/slide.ome.tiff", ["/repo/gen/slide.ome.tiff"]],
    ["cellprofiler -c -r -p pipeline.cppipe -o gen/output -i images", ["/repo/gen/output"]],
    ["ilastik --headless --project=classifier.ilp --output_filename_format='gen/{name}_Probabilities.h5' slide.png", ["/repo/gen/{name}_Probabilities.h5"]],
    ["cellpose --dir images --savedir gen/masks --pretrained_model cyto3 --diameter 30 --save_tif", ["/repo/gen/masks"]],
    ["run_infer --input_dir=images --output_dir=gen/hovernet --model_mode=fast", ["/repo/gen/hovernet"]],
    ["showinf slide.svs", []],
    ["qupath script.groovy", []],
    ["napari gen/t1.nii.gz", []],
    ["conda run -n neuro dcm2niix -o gen/nifti dicom/sub-01", ["/repo/gen/nifti"]],
    ["python3 heudiconv.py -d dicom/{subject} -s 01 -f heuristic.py -o gen/bids", ["/repo/gen/bids"]],
    ["xvfb-run -a -e gen/xvfb.log fsl_anat -i gen/t1.nii.gz -o gen/t1.anat", ["/repo/gen/xvfb.log", "/repo/gen/t1.anat"]],
    ["timeout 600 eddy --imain=gen/dwi.nii.gz --mask=gen/mask.nii.gz --out=gen/eddy_corrected", ["/repo/gen/eddy_corrected"]],
    ["pnpm run segment", []],
    ["dcm2niix --help", []],
    ["flirt -in gen/func.nii.gz -ref gen/t1.nii.gz -out gen/out.nii.gz --dry-run", []],
    ["constructor -o gen/out.nii.gz", []],
    ["toString --output gen/out.nii.gz", []],
    ["__proto__ -o gen/out.nii.gz", []],
    ["hasOwnProperty --prefix gen/out", []],
    ["dcm2niix --constructor gen/out dicom/sub-01", ["/repo/dicom/sub-01"]],
    ["flirt -in gen/func.nii.gz -ref gen/t1.nii.gz --toString gen/out.nii.gz", []],
    ["3dcalc -a gen/func.nii.gz -expr a --__proto__ gen/out", []],
    ["dcm2niix -o $DEST dicom/sub-01", []],
    ["bet gen/t1.nii.gz -", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
