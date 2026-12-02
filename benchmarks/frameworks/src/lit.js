import { LitElement, html } from 'lit';
import { links, settings, start, time } from './shared.js';
class Dashboard extends LitElement {
  static properties = { clock: {} };
  constructor() { super(); this.clock = time(); }
  createRenderRoot() { return this; }
  connectedCallback() { super.connectedCallback(); this.stop = start(state => { document.documentElement.dataset.theme = state.theme; this.clock = state.clock; }); }
  disconnectedCallback() { this.stop(); super.disconnectedCallback(); }
  render() { return html`<header><h1>${this.clock}</h1><button @click=${settings}>Settings</button></header><p>Your shortcuts</p><nav aria-label="Starter links">${links.map(([label, href]) => html`<a href=${href}>${label}</a>`)}</nav>`; }
}
customElements.define('benchmark-dashboard', Dashboard);
document.querySelector('main').append(document.createElement('benchmark-dashboard'));
