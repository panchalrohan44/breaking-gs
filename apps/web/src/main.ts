import './style.css';
import { GameApp } from './game/core/GameApp';

const container = document.querySelector<HTMLDivElement>('#app');
if (!container) {
  throw new Error('Missing #app container');
}

let appInstance: GameApp | null = null;
let disposed = false;

GameApp.create(container)
  .then((app) => {
    if (disposed) {
      app.dispose();
      return;
    }
    appInstance = app;
    app.start();
  })
  .catch((err) => {
    console.error("Failed to start Breaking G's:", err);
    container.innerHTML = `<pre style="color:#ff5555;padding:24px;font-family:monospace;">Failed to start Breaking G's:\n${err instanceof Error ? err.stack ?? err.message : String(err)}</pre>`;
  });

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposed = true;
    appInstance?.dispose();
    appInstance = null;
  });
}
