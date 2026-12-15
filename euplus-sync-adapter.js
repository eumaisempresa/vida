/* EU+ multifront staging adapter. libraries are copied under integrada/. */
(function (root) {
  'use strict';
  var script = document.currentScript;
  var frontId = script && script.dataset.frontId;
  var rootNode = document.getElementById('euplus-sync-root');
  var query = new URLSearchParams(window.location.search);
  var bridgeRequested = query.get('bridge') === 'mf';
  var reviewEnabled = root.EUPlusMF_STAGING_ENABLED === true;
  var bridgeUrl = typeof root.EUPlusMF_BRIDGE_URL === 'string' ? root.EUPlusMF_BRIDGE_URL : '';
  var bridgeOrigin = typeof root.EUPlusMF_BRIDGE_ORIGIN === 'string' ? root.EUPlusMF_BRIDGE_ORIGIN : '';
  var mounted;

  function mount() {
    if (mounted || !rootNode || !root.EUPlusSyncUI || !root.EUPlusCourseClient || !root.EUPlusFrontStagingBridge) return;
    var bridge = root.EUPlusFrontStagingBridge;
    var enabled = bridgeRequested && reviewEnabled && Boolean(bridgeUrl) && Boolean(bridgeOrigin);
    var client = root.EUPlusCourseClient.createClient({
      enabled: enabled,
      bridgeUrl: bridgeUrl,
      bridgeOrigin: bridgeOrigin,
      frontId: frontId,
      consent: false
    });
    mounted = root.EUPlusSyncUI.mount({
      root: rootNode,
      client: client,
      frontId: frontId,
      title: 'Sincronização e validação · EU+ ' + frontId,
      getCourses: function () { return bridge.getCourses(); },
      getState: function () { return bridge.getState(); },
      getProgress: function (course, state) {
        return root.EUPlusCourseSyncProgress.deriveCourseMarkers(course, state, frontId);
      }
    });
    if (!enabled) {
      var status = mounted.panel.querySelector('.euplus-status');
      if (status) status.textContent = 'Staging desabilitado até revisão/E2E e configuração da origem exata da ponte. Nenhuma rede ou iframe foi iniciado.';
    }
  }

  window.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
