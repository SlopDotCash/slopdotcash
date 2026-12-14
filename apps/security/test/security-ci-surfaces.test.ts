// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('CI automation surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("statically classifies Drone Jsonnet and Starlark configurations", () => {
    assert.deepStrictEqual(surfacesOf(".drone.jsonnet"), ["installScripts", "source"]);
    assert.deepStrictEqual(surfacesOf(".drone.star"), ["installScripts", "source"]);
    assert.notInclude(surfacesOf("docs/example.star"), "installScripts");
  });

  it("vets CI and hook automation configs as install scripts so their downloads stay visible", () => {
    const paths = [
      ".github/workflows/ci.yml",
      ".github/workflows/release.yaml",
      ".github/actions/setup/action.yml",
      "local-action/action.yaml",
      ".gitlab-ci.yml",
      ".gitlab/ci/build.yml",
      ".circleci/config.yml",
      ".circleci/continue-config.yaml",
      ".buildkite/pipeline.yml",
      ".buildkite/pipeline.json",
      ".woodpecker.yml",
      ".woodpecker/test.yaml",
      "azure-pipelines.yml",
      ".azure-pipelines/templates/build.yaml",
      ".travis.yml",
      "appveyor.yml",
      ".appveyor.yaml",
      "bitbucket-pipelines.yml",
      ".drone.yml",
      "cloudbuild.yaml",
      "cloudbuild.json",
      ".pre-commit-config.yaml",
    ];
    const inspected = inspectRepository({
      files: paths.map((path) => ({
        path,
        bytes: utf8("run: curl https://downloads.example/tool.tgz\n"),
      })),
    });

    for (const path of paths) {
      const classification = inspected.classifications.find((entry) => entry.path === path);
      assert.deepStrictEqual(classification?.surfaces, ["installScripts", "source"], path);
    }
    assert.strictEqual(inspected.coverage.installScripts.items, paths.length);
    assert.deepStrictEqual(inspected.downloads, ["https://downloads.example/tool.tgz"]);
    assert.strictEqual(inspected.coverage.downloads.state, "partial");
    assert.include(
      inspected.visibilityGaps,
      "Install-time download not retrieved: https://downloads.example/tool.tgz",
    );

    for (const path of [
      ".github/dependabot.yml",
      ".github/workflows/nested/ci.yml",
      ".github/ISSUE_TEMPLATE/bug.yml",
      ".gitlab/issue_templates/bug.yml",
      "docs/pipeline.yml",
    ]) {
      assert.notInclude(surfacesOf(path), "installScripts", path);
    }
  });
});
