import { TOGETHER_LIMIT } from '../brackets.js';
import {
  defaultPolicy,
  groupRuns,
  type Orientation,
  type OrientationPolicy,
  type OrientedRun,
} from '../runs.js';

const CLASS: Record<Exclude<Orientation, 'native'>, string> = {
  combine: 'vui-combine',
  upright: 'vui-upright',
  horizontal: 'vui-horizontal',
  sideways: 'vui-sideways',
};

function runNode({ text, orientation }: OrientedRun): Node {
  if (orientation === 'native') return document.createTextNode(text);
  const span = document.createElement('span');
  span.className = CLASS[orientation];
  span.textContent = text;
  return span;
}

/**
 * Builds nodes for `text`, wrapping only the runs whose orientation must change and the
 * stretches no column may break inside.
 */
export function orientedNodes(
  text: string,
  policy: OrientationPolicy = defaultPolicy,
  limit: number = TOGETHER_LIMIT,
): Node[] {
  return groupRuns(text, policy, limit).flatMap(({ together, runs }) => {
    const nodes = runs.map(runNode);
    if (!together) return nodes;
    const span = document.createElement('span');
    span.className = 'vui-together';
    span.append(...nodes);
    return [span];
  });
}

/**
 * Vertical text with per-run orientation. Light DOM, so page fonts and
 * `::highlight()` styles reach it.
 *
 * It owns its children: give it text through the `text` attribute or
 * property. Initial text content is read once if no attribute is set; a
 * framework that keeps rendering children into it will fight it.
 */
export class VuiText extends HTMLElement {
  static observedAttributes = [
    'text',
    'combine-digits',
    'upright-latin',
    'upright-cyrillic',
    'brackets',
    'together',
  ];
  #text: string | null = null;

  get text(): string {
    return this.#text ?? '';
  }
  set text(value: string) {
    this.setAttribute('text', value);
  }

  connectedCallback(): void {
    if (this.#text === null) this.#text = this.getAttribute('text') ?? this.textContent ?? '';
    this.#render();
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (name === 'text') this.#text = value ?? '';
    if (this.isConnected) this.#render();
  }

  #number(attr: string, fallback: number): number {
    const v = Number.parseInt(this.getAttribute(attr) ?? '', 10);
    return Number.isNaN(v) ? fallback : v;
  }

  #policy(): OrientationPolicy {
    return {
      ...defaultPolicy,
      combineDigits: this.#number('combine-digits', defaultPolicy.combineDigits),
      uprightLatin: this.#number('upright-latin', defaultPolicy.uprightLatin),
      uprightCyrillic: this.#number('upright-cyrillic', defaultPolicy.uprightCyrillic),
      brackets: this.getAttribute('brackets') === 'sideways' ? 'sideways' : 'native',
    };
  }

  #render(): void {
    const limit = this.#number('together', TOGETHER_LIMIT);
    this.replaceChildren(...orientedNodes(this.text, this.#policy(), limit));
  }
}
