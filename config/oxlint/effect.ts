import type { DummyRuleMap } from "oxlint";
import type { recommended } from "oxlint-plugin-effect/presets/recommended";

// `complexity` is the one entry the preset does not namespace, so it names the
// core rule rather than an Effect one.
type EffectRuleName = Exclude<keyof typeof recommended, "complexity">;

/**
 * Every rule `presets.recommended` carries, at the severity the preset chose,
 * except a rule turned off here with its reason beside it.
 *
 * `satisfies` over the preset's own key union is what makes a rule the preset
 * adds or renames fail to compile here, rather than arrive silently enabled or
 * leave a dead key behind.
 *
 * A rule a named path cannot satisfy is turned off in the override block that
 * names that path, with the reason beside it.
 */
export const effectRules = {
  "effect/maxCognitiveComplexity": ["error", { max: 21 }],
  "effect/maxHalsteadDifficulty": ["error", { max: 79 }],
  "effect/noAliasTestLayer": "error",
  "effect/noArrayFilterMap": "error",
  "effect/noAs": "error",
  "effect/noAsyncFunction": "error",
  "effect/noChainedTypeAssertions": "error",
  // Off: a line comment stays where no name or type can carry the reason, and
  // this rule also reports the `@vitest-environment` line a test file needs.
  "effect/noComments": "off",
  "effect/noConditionalEmptyObjectSpread": "error",
  "effect/noDynamicImports": "error",
  "effect/noEagerAcquire": "error",
  "effect/noEffectBind": "error",
  "effect/noEffectBunTestItCall": "error",
  "effect/noEffectDo": "error",
  "effect/noEffectRunInTests": "error",
  "effect/noFixedWaitInTests": "error",
  "effect/noGlobals": "error",
  "effect/noInlineProvide": "error",
  "effect/noKnownValueWidening": "error",
  "effect/noLintEvasion": "error",
  "effect/noLocaleCompare": "error",
  "effect/noManagedRuntimeInEffect": "error",
  "effect/noModuleLevelMutableState": "error",
  "effect/noModuleMocks": "error",
  "effect/noModulePathFacts": "error",
  "effect/noNestedEffectGen": "error",
  "effect/noNewError": "error",
  "effect/noNewPromise": "error",
  "effect/noNodeBuiltinImport": "error",
  "effect/noNullish": "error",
  "effect/noObjectParameters": "error",
  "effect/noPerCallCacheConstruction": "error",
  "effect/noPointFreeLog": "error",
  "effect/noPromiseChainsInTests": "error",
  "effect/noReduceAccumulatorCopy": "error",
  "effect/noReflectApply": "error",
  "effect/noReflectGet": "error",
  "effect/noRepoTempDirectory": "error",
  "effect/noRunCollectOnUnboundedStream": "error",
  "effect/noRuntimeTypeof": "error",
  "effect/noSequentialEffectAll": "error",
  "effect/noShapeInSymbolNames": "error",
  "effect/noSharedTestHome": "error",
  "effect/noSilentCatchAll": "error",
  "effect/noTernary": "error",
  "effect/noTestGlobals": "error",
  "effect/noTestLifecycleHooks": "error",
  "effect/noThrowStatement": "error",
  "effect/noTryCatch": "error",
  "effect/noUnboundedConcurrency": "error",
  "effect/noUnboundedRetry": "error",
  "effect/noUnknownParameters": "error",
  "effect/noUnknownReturns": "error",
  "effect/noUnknownTypeAliases": "error",
  "effect/noUnsafeDictionaryType": "error",
  "effect/noWidenThenAssert": "error",
  "effect/preferCatchTag": "error",
  "effect/preferEffectFn": "error",
  "effect/preferMatchTagsExhaustive": "error",
  "effect/preferPredicateIsTagged": "error",
  "effect/preferSchemaTaggedUnion": "error",
  "effect/preferServiceOf": "error",
  "effect/preferTaggedConstructors": "error",
  "effect/requireForceKillAfter": "error",
  "effect/requireNamedEffectFn": "error",
  "effect/requireSuppressionReason": "error",
} satisfies Record<EffectRuleName, DummyRuleMap[string]>;
