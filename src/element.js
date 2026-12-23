// <ani-icon name="bell" trigger="hover|click|loop|none" size="24" stroke-width="2" color="..."></ani-icon>
// Toggle icons: <ani-icon name="menu-toggle" state="on"></ani-icon>; clicking flips
// `state` and fires a bubbling `ani-toggle` event with `detail.on`.
// Click sounds: <ani-icon name="bell" sound></ani-icon>, or sound="ding" to pick one.
import { icons } from './all.js';
import { createElement, play, stop, setState } from './runtime.js';

const RENDER_ATTRS = ['name', 'size', 'trigger', 'stroke-width', 'color', 'duration', 'absolute-stroke-width', 'sound'];

export class AniconElement extends HTMLElement {
  static get observedAttributes() {
    return [...RENDER_ATTRS, 'state'];
  }
  connectedCallback() {
    this.render();
  }
  attributeChangedCallback(name) {
    if (!this.isConnected) return;
    if (name === 'state') setState(this.firstElementChild, this.getAttribute('state') === 'on');
    else this.render();
  }
  render() {
    const icon = icons[this.getAttribute('name')];
    this.replaceChildren();
    if (!icon) return;
    if (!this.style.display) this.style.display = 'inline-flex';
    const svg = createElement(icon, {
      size: this.getAttribute('size') || 24,
      trigger: this.getAttribute('trigger') || undefined,
      strokeWidth: this.getAttribute('stroke-width') || 2,
      color: this.getAttribute('color') || undefined,
      duration: this.getAttribute('duration') || undefined,
      absoluteStrokeWidth: this.hasAttribute('absolute-stroke-width'),
      sound: this.hasAttribute('sound') ? this.getAttribute('sound') || true : undefined,
      state: icon.toggle ? this.getAttribute('state') === 'on' : undefined,
    });
    svg.addEventListener('ani-toggle', (e) => {
      const want = e.detail.on ? 'on' : 'off';
      if (this.getAttribute('state') !== want) this.setAttribute('state', want);
    });
    this.appendChild(svg);
  }
  play() {
    return play(this.firstElementChild);
  }
  stop() {
    stop(this.firstElementChild);
  }
  toggle(on) {
    return setState(this.firstElementChild, on);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ani-icon')) {
  customElements.define('ani-icon', AniconElement);
}
