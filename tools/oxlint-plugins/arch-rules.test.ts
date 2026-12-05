import { describe, expect, it } from "vite-plus/test";
import plugin from "./arch-rules.js";
import componentFileNaming from "./arch-rules/component-file-naming.js";
import featureBoundaries from "./arch-rules/feature-boundaries.js";
import layerBoundaries from "./arch-rules/layer-boundaries.js";
import noAppModuleMock from "./arch-rules/no-app-module-mock.js";
import noRouteRootImports from "./arch-rules/no-route-root-imports.js";
import noSizeProps from "./arch-rules/no-size-props.js";
import routeImportsItsComponent from "./arch-rules/route-imports-its-component.js";
import sharedImportsNoDomain from "./arch-rules/shared-imports-no-domain.js";

describe("arch-rules", () => {
  it("should expose each rule module under its rule key when the plugin named arch-rules is loaded", () => {
    expect(plugin).toStrictEqual({
      meta: { name: "arch-rules" },
      rules: {
        "component-file-naming": componentFileNaming,
        "feature-boundaries": featureBoundaries,
        "layer-boundaries": layerBoundaries,
        "no-app-module-mock": noAppModuleMock,
        "no-route-root-imports": noRouteRootImports,
        "no-size-props": noSizeProps,
        "route-imports-its-component": routeImportsItsComponent,

        "shared-imports-no-domain": sharedImportsNoDomain,
      },
    });
  });
});
