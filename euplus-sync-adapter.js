/* EU+ Vida: conteúdo aberto; conta e sincronização são opcionais. */
(function (root) {
  'use strict';
  var script = document.currentScript;
  var frontId = script && script.dataset.frontId || 'vida';
  var rootNode = document.getElementById('euplus-sync-root');
  function mount() {
    if (!rootNode || rootNode.dataset.mounted === 'true') return;
    rootNode.dataset.mounted = 'true';
    if (!root.EUPlusSyncUI || !root.EUPlusCourseClient || !root.EUPlusFrontStagingBridge) return;
    var client = root.EUPlusCourseClient.createClient({
      enabled: root.EUPlusMF_STAGING_ENABLED === true,
      bridgeUrl: root.EUPlusMF_BRIDGE_URL,
      bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN,
      frontId: frontId,
      consent: false,
      certificateEnabled: root.EUPlusMF_CERTIFICATE_ENABLED === true
    });
    root.EUPlusCertificateRevocationClient = Object.freeze({
      revokeCertificateDisplayByToken: function (token) { return client.revokeCertificateDisplayByToken(token); },
      revokeByToken: function (token) { return client.revokeCertificateDisplayByToken(token); }
    });
    if (root.location && root.location.origin === root.EUPlusMF_SITE_ORIGIN && typeof client.getFinalAvailabilityReadOnly === 'function') root.EUPlusFinalAvailabilityClient = Object.freeze({ getFinalAvailabilityReadOnly: function (courseId) { return client.getFinalAvailabilityReadOnly(courseId); } });
    // A referência é volátil: logout/opt-out invalida o token no próprio cliente.
    root.EUPlusActiveCourseClient = client;
    root.EUPlusSyncUI.mount({
      root: rootNode,
      client: client,
      frontId: frontId,
      title: 'Cadastro e sincronização opcional · EU+ ' + frontId,
      getCourses: root.EUPlusFrontStagingBridge.getCourses,
      getState: root.EUPlusFrontStagingBridge.getLearningState,
      clearState: function (reason) { return root.EUPlusFrontStagingBridge.clearLearningState(reason); },
      replaceState: root.EUPlusFrontStagingBridge.replaceLearningState,
      getProgress: root.EUPlusFrontStagingBridge.getProgress,
      eventTarget: root,
      onAccessModeChanged: function (detail) {
        root.dispatchEvent(new CustomEvent('euplus:access-mode-changed', { detail: detail }));
      },
      onSyncStatusChanged: function (detail) {
        root.dispatchEvent(new CustomEvent('euplus:sync-status-changed', { detail: detail }));
      },
      onConsentChanged: function (detail) {
        root.dispatchEvent(new CustomEvent('euplus:account-consent-changed', { detail: detail }));
      }
    });
  }
  root.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
