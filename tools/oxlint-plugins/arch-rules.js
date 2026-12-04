import componentFileNaming from "./arch-rules/component-file-naming.js";
import layerBoundaries from "./arch-rules/layer-boundaries.js";
import noAppModuleMock from "./arch-rules/no-app-module-mock.js";
import noSizeProps from "./arch-rules/no-size-props.js";
import routeImportsItsComponent from "./arch-rules/route-imports-its-component.js";
import sharedBoundaries from "./arch-rules/shared-boundaries.js";

const plugin = {
  meta: { name: "arch-rules" },
  rules: {
    "component-file-naming": componentFileNaming,
    "layer-boundaries": layerBoundaries,
    "no-app-module-mock": noAppModuleMock,
    "no-size-props": noSizeProps,
    "route-imports-its-component": routeImportsItsComponent,
    "shared-boundaries": sharedBoundaries,
  },
};

export default plugin;
