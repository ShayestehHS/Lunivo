import { createSignal, onCleanup, For } from 'solid-js';
import { render } from 'solid-js/web';
import { links, settings, start, time } from './shared.js';
function App() {
  const [clock, setClock] = createSignal(time());
  onCleanup(start(state => { document.documentElement.dataset.theme = state.theme; setClock(state.clock); }));
  return <><header><h1>{clock()}</h1><button onClick={settings}>Settings</button></header><p>Your shortcuts</p><nav aria-label="Starter links"><For each={links}>{([label, href]) => <a href={href}>{label}</a>}</For></nav></>;
}
render(() => <App />, document.querySelector('main')!);
