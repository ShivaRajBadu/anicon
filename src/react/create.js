// React bindings: every icon is a component that renders the animated SVG.
import * as React from 'react';
import { injectStyles, play, rootAttributes } from '../runtime.js';

const h = React.createElement;
const useInsert = React.useInsertionEffect || React.useLayoutEffect;

const camel = (k) => (k.startsWith('--') || k.startsWith('data-') || k.startsWith('aria-') ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()));

function styleObject(s) {
  const out = {};
  for (const decl of s.split(';')) {
    const i = decl.indexOf(':');
    if (i > 0) out[decl.slice(0, i).trim()] = decl.slice(i + 1).trim();
  }
  return out;
}

function toProps(attrs, key) {
  const props = key === undefined ? {} : { key };
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') props.className = v;
    else if (k === 'style') props.style = styleObject(v);
    else props[camel(k)] = v;
  }
  return props;
}

const renderNode = ([tag, attrs, children], i) => h(tag, toProps(attrs, i), children ? children.map(renderNode) : undefined);

/**
 * Props: size, color, strokeWidth, absoluteStrokeWidth, trigger ('hover' | 'click' | 'loop' | 'none'),
 * duration (ms or CSS time), className, plus any SVG props. The ref points at the <svg>;
 * call `play(ref.current)` to replay the animation from code.
 * Toggle icons also take `on` (controlled), `defaultOn` and `onToggle(on)`.
 */
export function createReactIcon(icon, displayName) {
  const Component = React.forwardRef(function AnimatedIcon(
    { size, color, strokeWidth, absoluteStrokeWidth, trigger, duration, className, onClick, style, children, on, defaultOn = false, onToggle, ...rest },
    ref,
  ) {
    useInsert(() => injectStyles(), []);
    const [inner, setInner] = React.useState(defaultOn);
    const current = on ?? inner;
    const attrs = rootAttributes(icon, { size, color, strokeWidth, absoluteStrokeWidth, trigger, duration, class: className, state: icon.toggle ? current : undefined });
    const props = toProps(attrs);
    const handleClick = (event) => {
      const svg = event.currentTarget;
      if (trigger !== 'none') {
        if (icon.toggle) {
          const next = !current;
          if (on === undefined) setInner(next);
          if (next) play(svg);
          if (onToggle) onToggle(next);
        } else if (!trigger || trigger === 'hover' || trigger === 'click') play(svg);
      }
      if (onClick) onClick(event);
    };
    return h(
      'svg',
      { ...props, style: { ...props.style, ...style }, ref, onClick: handleClick, ...rest },
      ...icon.tree.map(renderNode),
      children,
    );
  });
  Component.displayName = displayName;
  return Component;
}

export { play, stop } from '../runtime.js';
