/* EU+ Vida: conteúdo aberto; conta e sincronização são opcionais. */
(function (root) {
  'use strict';
  var script = document.currentScript;
  var frontId = script && script.dataset.frontId || 'vida';
  var rootNode = document.getElementById('euplus-sync-root');
  function runBridgeReadyPreflight() {
    try { if (new URLSearchParams(root.location.search || '').get('euplusBridgePreflight') !== 'ready-only') return; } catch (_) { return; }
    if (document.getElementById('euplus-bridge-preflight')) return;
    var status = document.createElement('p');
    status.id = 'euplus-bridge-preflight';
    status.setAttribute('role', 'status');
    status.textContent = 'Preflight somente de handshake: nenhuma chamada de conta ou certificado será feita.';
    (document.body || document.documentElement).appendChild(status);
    if (!root.EUPlusCourseClient || typeof root.EUPlusCourseClient.createTransport !== 'function') { status.textContent = 'Cliente de ponte indisponível; nenhuma RPC foi enviada.'; return; }
    var probe = root.EUPlusCourseClient.createTransport({ enabled: root.EUPlusMF_STAGING_ENABLED === true, bridgeUrl: root.EUPlusMF_BRIDGE_URL || '', bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN || '', window: root, document: document });
    if (!probe.enabled) { status.textContent = 'Ponte desabilitada ou URL/origem inválida; nenhum iframe ou RPC foi usado.'; probe.dispose(); return; }
    probe.checkReady(15000).then(function (origin) { status.textContent = 'Handshake ready confirmado. Pai: ' + root.location.origin + '; origem da ponte: ' + origin + '. Nenhuma RPC foi enviada.'; probe.dispose(); }, function (error) { status.textContent = 'Handshake ready não confirmado: ' + (error && error.message || 'sem detalhe') + '. Nenhuma RPC foi enviada.'; probe.dispose(); });
  }
  function mount() {
    runBridgeReadyPreflight();
    if (!rootNode || rootNode.dataset.mounted === 'true') return;
    rootNode.dataset.mounted = 'true';
    if (!root.EUPlusSyncUI || !root.EUPlusCourseClient || !root.EUPlusFrontStagingBridge) return;
    root.EUPlusSyncUI.mount({
      root: rootNode,
      client: root.EUPlusCourseClient.createClient({
        enabled: root.EUPlusMF_STAGING_ENABLED === true,
        bridgeUrl: root.EUPlusMF_BRIDGE_URL,
        bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN,
        frontId: frontId,
        consent: false,
        certificateEnabled: root.EUPlusMF_CERTIFICATE_ENABLED === true
      }),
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
      }
    });
  }
  root.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
