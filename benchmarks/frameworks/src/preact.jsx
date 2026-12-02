/** @jsx h */
/** @jsxFrag Fragment */
import { h, render, Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { links, settings, start, time } from './shared.js';
function App() {
  const [clock, setClock] = useState(time());
  useEffect(() => start(state => { document.documentElement.dataset.theme = state.theme; setClock(state.clock); }), []);
  return <><header><h1>{clock}</h1><button onClick={settings}>Settings</button></header><p>Your shortcuts</p><nav aria-label="Starter links">{links.map(([label, href]) => <a href={href} key={href}>{label}</a>)}</nav></>;
}
render(<App />, document.querySelector('main'));
