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

describe("shellWrites photogrammetry", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("colmap feature_extractor --database_path gen/database.db --image_path images", "/repo")).toEqual(["/repo/gen/database.db"]);
    expect(shellWrites("colmap exhaustive_matcher --database_path gen/database.db", "/repo")).toEqual(["/repo/gen/database.db"]);
    expect(shellWrites("colmap mapper --database_path database.db --image_path images --output_path gen/sparse", "/repo")).toEqual(["/repo/gen/sparse"]);
    expect(shellWrites("colmap model_converter --input_path sparse/0 --output_path gen/model.ply --output_type PLY", "/repo")).toEqual(["/repo/gen/model.ply"]);
    expect(shellWrites("colmap image_undistorter --image_path images --input_path sparse/0 --output_path gen/dense", "/repo")).toEqual(["/repo/gen/dense"]);
    expect(shellWrites("meshroom_batch --input images --output gen/meshroom", "/repo")).toEqual(["/repo/gen/meshroom"]);
    expect(shellWrites("aliceVision_featureExtraction --input sfm.abc --output gen/features", "/repo")).toEqual(["/repo/gen/features"]);
    expect(shellWrites("aliceVision_featureMatching --input sfm.abc --featuresFolder features --output gen/matches", "/repo")).toEqual(["/repo/gen/matches"]);
    expect(shellWrites("aliceVision_structureFromMotion --input sfm.abc --output gen/sfm.abc", "/repo")).toEqual(["/repo/gen/sfm.abc"]);
    expect(shellWrites("aliceVision_meshing --input sfm.abc --outputMesh gen/mesh.obj", "/repo")).toEqual(["/repo/gen/mesh.obj"]);
    expect(shellWrites("aliceVision_texturing --input mesh.obj --output gen/textures", "/repo")).toEqual(["/repo/gen/textures"]);
    expect(shellWrites("openMVG_main_SfMInit_ImageListing -i images -o gen/matches", "/repo")).toEqual(["/repo/gen/matches"]);
    expect(shellWrites("openMVG_main_ComputeFeatures -i gen/matches/sfm_data.json -o gen/matches", "/repo")).toEqual(["/repo/gen/matches"]);
    expect(shellWrites("openMVG_main_IncrementalSfM -i matches/sfm_data.json -m matches -o gen/reconstruction", "/repo")).toEqual(["/repo/gen/reconstruction"]);
    expect(shellWrites("openMVG_main_GlobalSfM -i matches/sfm_data.json -m matches -o gen/reconstruction", "/repo")).toEqual(["/repo/gen/reconstruction"]);
    expect(shellWrites("cd gen && colmap mapper --database_path ../database.db --image_path ../images --output_path sparse", "/repo")).toEqual(["/repo/gen/sparse"]);
    expect(shellWrites("sudo colmap feature_extractor --database_path gen/database.db --image_path images", "/repo")).toEqual(["/repo/gen/database.db"]);
    expect(shellWrites("colmap --help", "/repo")).toEqual([]);
    expect(shellWrites("colmap gui", "/repo")).toEqual([]);
    expect(shellWrites("colmap mapper --database_path database.db --image_path images --output_path -", "/repo")).toEqual([]);
    expect(shellWrites("colmap mapper --output_path /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("openMVG_main_ComputeFeatures -i sfm_data.json -o https://example.com/matches", "/repo")).toEqual([]);
    expect(shellWrites("meshroom_batch --input images --output $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
