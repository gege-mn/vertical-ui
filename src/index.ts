// Safe to import during server rendering: nothing here touches the DOM until called.
export { adjustBreak, type Span, TOGETHER_LIMIT, unbreakableSpans } from './brackets.js';
export {
  defaultPolicy,
  groupRuns,
  type Orientation,
  type OrientationPolicy,
  type OrientedRun,
  orient,
  orientRuns,
  type Run,
  type RunGroup,
  type RunKind,
  segment,
  standsUpright,
} from './runs.js';
export {
  applySpine,
  measureSpine,
  offsetFromSpineEm,
  SPINE_PROBE,
  type SpineMetrics,
  type SpineOptions,
  spineOffsetEm,
} from './spine.js';
