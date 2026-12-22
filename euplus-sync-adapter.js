/* EU+ access adapter: código temporário obrigatório; cadastro opcional para salvar andamento. */
(function (root) {
  'use strict';
  var script = document.currentScript, frontId = script && script.dataset.frontId, rootNode = document.getElementById('euplus-sync-root');
  var enabled = false; // A integração legada por código não pode ser reativada sem uma implementação nova e validada.
  function mount() {
    if (!rootNode || rootNode.dataset.mounted === 'true') return;
    if (!enabled) {
      rootNode.dataset.mounted = 'true';
      rootNode.innerHTML = '<section class="euplus-sync-panel euplus-access-panel" aria-labelledby="euplus-sync-title"><p class="euplus-eyebrow">EU+ · acesso aberto</p><h2 id="euplus-sync-title">Cadastro opcional</h2><p>O conteúdo está aberto sem código por e-mail e sem passe de 60 dias. O andamento fica apenas enquanto esta página está aberta e pode ser perdido ao recarregar ou fechar; não há salvamento em conta disponível nesta versão.</p><p>Salvar progresso e trabalhos em conta dependerá de cadastro opcional com consentimento explícito quando a integração estiver disponível; atualizações e novidades exigem opt-in separado.</p></section>';
      return;
    }
    if (!root.EUPlusSyncUI || !root.EUPlusCourseClient || !root.EUPlusFrontStagingBridge) return;
    rootNode.dataset.mounted = 'true';
    var bridge = root.EUPlusFrontStagingBridge;
    var legacyRoot = document.getElementById('euplus-legacy-recovery');
    if (legacyRoot && root.EUPlusLegacyRecovery) root.EUPlusLegacyRecovery.mountLegacyRecovery({
      root: legacyRoot,
      frontId: frontId,
      storage: root.localStorage,
      eventTarget: root,
      getMode: function () { return { mode: bridge.getMode() }; },
      getState: function () { return bridge.getLearningState(); },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      normalizeLegacy: function (value) { return bridge.normalizeLegacy(value); }
    });
    var client = root.EUPlusCourseClient.createClient({ enabled: enabled, bridgeUrl: root.EUPlusMF_BRIDGE_URL, bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN, frontId: frontId, consent: false });
    var mounted = root.EUPlusSyncUI.mount({
      root: rootNode,
      client: client,
      frontId: frontId,
      title: 'Acesso e andamento · EU+ ' + frontId,
      getCourses: function () { return bridge.getCourses(); },
      getState: function () { return bridge.getLearningState(); },
      clearState: function () { return bridge.clearLearningState ? bridge.clearLearningState() : false; },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      getProgress: function (course) { return bridge.getProgress(course); },
      eventTarget: root
    });
    if (!enabled) {
      var status = mounted.panel.querySelector('[data-status]');
      if (status) status.textContent = 'Cadastro e salvamento em conta estão indisponíveis nesta versão. O andamento fica apenas enquanto esta página está aberta e pode ser perdido ao recarregar ou fechar, sem código ou passe.';
      ['[data-access-flow]', '[data-options]', '[data-temporary-reentry]', '[data-register]', '[data-account]'].forEach(function (selector) {
        var node = mounted.panel.querySelector(selector);
        if (node) node.hidden = true;
      });
    }
  }
  root.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
