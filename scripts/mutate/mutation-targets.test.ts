import { describe, expect, it } from "vite-plus/test";
import { mutateCommand, mutationTargets } from "./mutation-targets.ts";

describe(mutationTargets, () => {
  it.each([
    "src/entities/user/gateway/read.ts",
    "scripts/rename-project/rename-project.ts",
    "scripts/smoke/smoke.ts",
    "tools/oxlint-plugins/arch-rules/layers.js",
    ".claude/hooks/pre-bash-guard/pre-bash-guard-decision.ts",
    ".github/scripts/mutation-gate/mutation-gate.ts",
  ])(
    "should mutate %s when it is a module the coverage gate measures",
    (file) => {
      expect(mutationTargets([file])).toStrictEqual([file]);
    }
  );

  it.each([
    ["a test", "src/entities/user/gateway/read.test.ts"],
    [
      "a test under .github",
      ".github/scripts/mutation-gate/mutation-gate.test.ts",
    ],
    ["page copy", "src/pages/(home)/_components/home.content.ts"],
    ["a component", "src/pages/(home)/_components/home-page.tsx"],
    ["what the smoke run expects", "scripts/smoke/smoke.expected.ts"],
    ["the Worker's secret declarations", "src/env.ts"],
    ["a page's server file", "src/pages/profile/index.server.ts"],
    ["a middleware", "src/middleware/02.current-user.ts"],
    ["an API route", "src/routes/api/avatars.ts"],
    ["a command's entry", "scripts/smoke/smoke.entry.ts"],
    ["a generated file", "src/routeTree.gen.ts"],
    ["a test helper", "src/shared/testing/local-bindings.ts"],
    ["a file outside the measured roots", "docs/schema.ts"],
    ["a declaration file", "src/vite-env.d.ts"],
  ])("should leave %s unmutated when the file is %s", (_label, file) => {
    expect(mutationTargets([file])).toStrictEqual([]);
  });
});

describe(mutateCommand, () => {
  const TRACKED = [
    "src/shared/lib/utils.ts",
    "src/shared/lib/utils.test.ts",
    "db/schema.ts",
  ];

  it("should mutate every mutated tracked file when the command names none", () => {
    expect(mutateCommand([], TRACKED)).toStrictEqual({
      args: ["run", "src/shared/lib/utils.ts"],
      kind: "run",
    });
  });

  it("should mutate the named mutated files and pass the flags through when the command names files", () => {
    expect(
      mutateCommand(
        ["--json", "src/entities/user/gateway/read.ts", "db/schema.ts"],
        TRACKED
      )
    ).toStrictEqual({
      args: ["run", "src/entities/user/gateway/read.ts", "--json"],
      kind: "run",
    });
  });

  it("should mutate every mutated tracked file and pass the flags through when the command passes flags alone", () => {
    expect(mutateCommand(["--json"], TRACKED)).toStrictEqual({
      args: ["run", "src/shared/lib/utils.ts", "--json"],
      kind: "run",
    });
  });

  it.each([
    ["apart", ["--since", "origin/main"]],
    ["joined by =", ["--since=origin/main"]],
  ])(
    "should keep a flag's value with the flag when the value is written %s",
    (_label, argv) => {
      expect(mutateCommand(argv, TRACKED)).toStrictEqual({
        args: ["run", "src/shared/lib/utils.ts", "--since", "origin/main"],
        kind: "run",
      });
    }
  );

  it("should mutate the mutated files under a directory when the command names the directory", () => {
    expect(mutateCommand(["src/shared/lib/"], TRACKED)).toStrictEqual({
      args: ["run", "src/shared/lib/utils.ts"],
      kind: "run",
    });
  });

  it("should leave out a file whose path only begins with the directory's name when the command names the directory", () => {
    expect(
      mutateCommand(
        ["src/shared/lib"],
        ["src/shared/lib/utils.ts", "src/libs.ts"]
      )
    ).toStrictEqual({ args: ["run", "src/shared/lib/utils.ts"], kind: "run" });
  });

  it("should mutate the one file under a directory when the directory holds one", () => {
    expect(mutateCommand(["src/shared"], ["src/shared/only.ts"])).toStrictEqual(
      { args: ["run", "src/shared/only.ts"], kind: "run" }
    );
  });

  it("should pass every id through when the command names more than one mutant", () => {
    expect(
      mutateCommand(["--mutant", "abcd", "--mutant", "efgh"], TRACKED)
    ).toStrictEqual({
      args: [
        "run",
        "src/shared/lib/utils.ts",
        "--mutant",
        "abcd",
        "--mutant",
        "efgh",
      ],
      kind: "run",
    });
  });

  it("should run nothing when no named file is mutated", () => {
    expect(mutateCommand(["db/schema.ts"], TRACKED)).toStrictEqual({
      kind: "nothing",
      reason: "None of these files is mutated, so there is nothing to run.",
    });
  });
});
