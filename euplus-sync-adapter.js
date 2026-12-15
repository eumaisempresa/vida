/* EU+ multifront adapter: cadastro consentido e sincronização, sem ações de certificado/exclusão. */
(function (root) {
  'use strict';
  var script = document.currentScript;
  var frontId = script && script.dataset.frontId;
  var rootNode = document.getElementById('euplus-sync-root');
  var reviewEnabled = root.EUPlusMF_STAGING_ENABLED === true;
  var siteOrigin = typeof root.EUPlusMF_SITE_ORIGIN === 'string' ? root.EUPlusMF_SITE_ORIGIN : '';
  var onOfficialOrigin = Boolean(root.location && root.location.origin === siteOrigin);
  var bridgeUrl = typeof root.EUPlusMF_BRIDGE_URL === 'string' ? root.EUPlusMF_BRIDGE_URL : '';
  var bridgeOrigin = typeof root.EUPlusMF_BRIDGE_ORIGIN === 'string' ? root.EUPlusMF_BRIDGE_ORIGIN : '';
  var mounted;
  function mount() {
    if (mounted || !rootNode || !root.EUPlusSyncUI || !root.EUPlusCourseClient || !root.EUPlusCourseSyncProgress || !root.EUPlusFrontStagingBridge) return;
    var bridge = root.EUPlusFrontStagingBridge;
    var enabled = reviewEnabled && onOfficialOrigin && Boolean(bridgeUrl) && Boolean(bridgeOrigin);
    var client = root.EUPlusCourseClient.createClient({ enabled: enabled, bridgeUrl: bridgeUrl, bridgeOrigin: bridgeOrigin, frontId: frontId, consent: false });
    mounted = root.EUPlusSyncUI.mount({
      root: rootNode, client: client, frontId: frontId,
      title: 'Cadastro e sincronização · EU+ ' + frontId,
      getCourses: function () { return bridge.getCourses(); },
      getState: function () { return {}; },
      getProgress: function (course) { return bridge.getProgress(course); },
      allowCertificateTools: false,
      allowDeleteAction: false
    });
    if (!enabled) {
      var status = mounted.panel.querySelector('.euplus-status');
      if (status) status.textContent = onOfficialOrigin ? 'Conexão ainda não configurada. Nenhuma rede ou iframe foi iniciado.' : 'Conexão disponível somente no domínio oficial EU+. Nenhuma rede ou iframe foi iniciado.';
    }
  }
  window.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
