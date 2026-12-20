// Keeps test runs of the app off the screen: load it with NODE_OPTIONS=--require ./scripts/hidden-window.cjs (from
// packages/desktop). Every window sits just past the left edge of the main screen, with one pixel column of its border
// on it, lets clicks through and has no taskbar button. That pixel keeps the window on a screen, so Windows sizes it as
// a normal window (a window off every screen gets its frame added to its size). Screenshots through the debugging port
// still work. It waits a tick (the electron module is not there yet at --require time) and does nothing in the app's
// helper processes. The app itself never loads it.
setImmediate(() => {
  let electron;
  try { electron = require('electron'); } catch { return; }
  const { app, BrowserWindow, screen } = electron;
  if (!app || !BrowserWindow) return;
  // A window that is covered or off screen is not drawn by Chromium (transitions freeze, no resize events): never
  // treat it as covered.
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  const park = (w) => {
    try {
      const main = screen.getPrimaryDisplay().bounds;
      const [width] = w.getSize();
      const [x, y] = w.getPosition();
      if (x !== main.x - width + 1 || y !== main.y) w.setPosition(main.x - width + 1, main.y);
    } catch { /* destroyed */ }
  };
  BrowserWindow.prototype.center = function () { park(this); };
  app.on('browser-window-created', (_e, w) => {
    try {
      w.setIgnoreMouseEvents(true);
      w.setSkipTaskbar(true);
      w.setFocusable(false);
      // A test capture wants a 1920 x 1080 page; the smoke run sets its own sizes.
      if (process.env.LORE_FORGE_SMOKE !== '1') w.setContentSize(1920, 1080);
    } catch { /* destroyed */ }
    park(w);
    w.webContents.setBackgroundThrottling(false);
    for (const e of ['show', 'resize', 'move', 'restore']) w.on(e, () => park(w));
    // Maximized or full screen it would cover the main screen: back to a window of the size it had.
    w.on('maximize', () => { w.unmaximize(); if (process.env.LORE_FORGE_SMOKE !== '1') w.setContentSize(1920, 1080); park(w); });
    w.on('enter-full-screen', () => { w.setFullScreen(false); park(w); });
  });
});
