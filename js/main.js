/* global window, document */
(function (root) {
  'use strict';

  function boot() {
    const MCS = root.MCS;
    if (!MCS || !MCS.Data || !MCS.Storage || !MCS.Engine || !MCS.UI) return;

    MCS.Storage.load();
    const canvas = document.getElementById('game-canvas');

    let ui = null;
    const engine = MCS.Engine.createEngine({
      canvas,
      onLevelUp: (choices, level, rerollsLeft) => ui && ui.showLevelUp(choices, level, rerollsLeft),
      onChest: (chestRes) => ui && ui.showChest(chestRes),
      onFiveEvo: (evolvedIds) => ui && ui.showFiveEvo(evolvedIds),
      onGameOver: (summary) => ui && ui.showResult(summary),
      onVictory: (summary) => ui && ui.showResult(summary),
      onBossWarn: (text, type) => ui && ui.showBossBanner(text, type),
      onHud: (info) => ui && ui.updateHud(info),
    });

    ui = MCS.UI.createUI(engine);
    ui.bindEvents();
    ui.showScreen('menu');
    if (ui.shouldShowFirstVisitGuide && ui.shouldShowFirstVisitGuide()) {
      ui.openGuide(false, 0);
    }

    engine.bindInput();
    engine.startLoop();

    if (MCS.Auth && MCS.Auth.init) {
      MCS.Auth.init().then(() => {
        ui.refreshMenu();
      });
      root.addEventListener('pagehide', () => {
        MCS.Auth.flushCloudSave({ beacon: true });
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          MCS.Auth.flushCloudSave({ beacon: true });
        } else if (document.visibilityState === 'visible') {
          const st = engine.getState();
          if (MCS.Auth.isCloudSyncActive() && (!st || st.ended)) {
            MCS.Auth.syncFromCloud(false).then(() => ui.refreshMenu());
          }
        }
      });
      root.addEventListener('focus', () => {
        const st = engine.getState();
        if (MCS.Auth.isCloudSyncActive() && (!st || st.ended)) {
          MCS.Auth.syncFromCloud(false).then(() => ui.refreshMenu());
        }
      });
    }

    root.addEventListener('resize', () => {
      engine.resize();
    });

    // 保留除錯與展示用控制項於 window.MCS.app
    MCS.app = { engine, ui };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
