/* EU+ Access UI — código temporário obrigatório; cadastro e salvamento opcionais. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusSyncUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var FRONTS = ['empreender', 'negocio', 'gestor', 'vida', 'missao'];
  var LEGACY_SESSION_KEY = 'euplus:multifront:session:v1';
  var ACCESS_KEY_PREFIX = 'euplus:course-access:v1:';
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function text(v, max) { return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max || 200) : ''; }
  function escapeText(v) { return text(v, 500); }
  function courseId(course) { var c = obj(course); return text(c.course_id || c.courseId || c.id, 120); }
  function confirmReceivedCode(client, email, code, accountLogin) { return accountLogin ? client.confirmEmailCode(email, code) : client.verifyCourseAccessCode(email, code); }
  function sanitizeProfile(raw) { var p = obj(raw); return { firstName: text(p.firstName, 60), currentRole: text(p.currentRole, 120), desiredRole: text(p.desiredRole, 120), email: text(p.email, 254).toLowerCase(), whatsapp: text(p.whatsapp, 30) }; }
  function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email); }
  function validProfile(p) { return !!(p && p.firstName && p.currentRole && p.desiredRole && validEmail(p.email)); }
  function flags(value) { var out = {}; Object.keys(obj(value)).forEach(function (k) { var v = obj(value)[k]; if (v === true || v.concluido === true || v.concluida === true) out[k] = true; }); return out; }
  function mergeRemoteFlags(local, remote) { var a = obj(local), b = obj(remote), result = { modulos: {}, books: {}, avaliacoes: {} }; ['modulos', 'modules', 'books'].forEach(function (g) { var target = g === 'modules' ? 'modulos' : g; Object.assign(result[target], flags(a[g]), flags(b[g])); }); Object.assign(result.avaliacoes, flags(a.avaliacoes || a.miniProva), flags(b.avaliacoes || b.miniProva)); if (a.gestorProfileComplete === true || b.gestorProfileComplete === true) result.gestorProfileComplete = true; return result; }
  function accessStore(storage, frontId) {
    var s = storage || (typeof localStorage !== 'undefined' ? localStorage : null), key = ACCESS_KEY_PREFIX + text(frontId, 40);
    return {
      read: function () { if (!s) return null; try { var v = JSON.parse(s.getItem(key) || 'null'); return v && v.frontId === frontId && v.accessToken ? v : null; } catch (_) { return null; } },
      write: function (v) { if (s) s.setItem(key, JSON.stringify({ frontId: frontId, accessToken: text(v && v.accessToken, 4096), expiresAt: text(v && v.expiresAt, 80) })); },
      clear: function () { if (s) s.removeItem(key); }
    };
  }
  function clearClientSession(client) {
    if (!client) return;
    if (typeof client.setOptIn === 'function' && typeof client.isOptedIn === 'function' && client.isOptedIn()) client.setOptIn(false);
    if (typeof client.clearSession === 'function') client.clearSession();
  }
  function isExpiredAccessError(error, saved) {
    var expiresAt = saved && saved.expiresAt ? Date.parse(saved.expiresAt) : NaN;
    if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) return true;
    var code = text(error && (error.code || error.errorCode || error.name), 80).toLowerCase();
    var message = text(error && error.message || error, 300).toLowerCase();
    return /access[_ -]?expired|token[_ -]?expired|expired|expirad|401|unauthoriz/.test(code + ' ' + message)
      || /invalid[^a-z]+token|token[^a-z]+invalid/.test(code + ' ' + message);
  }
  function clone(value) { try { return JSON.parse(JSON.stringify(value == null ? {} : value)); } catch (_) { return {}; } }
  function same(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; } }
  function hasGenuineLearningState(value) { var x = obj(value), sections = ['modules', 'books', 'assessments', 'certificates', 'profile', 'journey']; return sections.some(function (key) { var section = x[key]; return section && typeof section === 'object' && Object.keys(section).length > 0; }); }
  function errorText(e) { var message = text(e && e.message || e, 300); if (/tempo esgotado/i.test(message)) return 'A tentativa demorou demais. Tente novamente; se o código já chegou, digite-o sem pedir outro.'; return message || 'Erro desconhecido.'; }
  function createCoordinator(options) {
    var o = options || {}, optedIn = false, closed = false, client = o.client || null;
    var generation = 0, revision = 0, conflict = null, timer = null, queue = Promise.resolve(), activeIdentity = null;
    function requireOptIn() { if (closed) throw new Error('Componente encerrado.'); if (!optedIn) throw new Error('Cadastro e consentimento necessários antes de sincronizar.'); }
    function getCourses() { return typeof o.getCourses === 'function' ? (o.getCourses() || []) : []; }
    function localState() { return typeof o.getState === 'function' ? clone(o.getState() || {}) : {}; }
    function optIn() { if (closed) throw new Error('Componente encerrado.'); optedIn = true; generation += 1; if (client && typeof client.setOptIn === 'function') client.setOptIn(true); return true; }
    function setIdentity(identity) {
      if (closed) throw new Error('Componente encerrado.');
      var next = text(identity, 4096);
      if (!next) throw new Error('Identidade da conta ausente.');
      if (activeIdentity && activeIdentity !== next) {
        generation += 1; conflict = null;
        if (timer) { clearTimeout(timer); timer = null; }
        if (typeof o.clearState === 'function') o.clearState();
      }
      activeIdentity = next; optedIn = true; generation += 1;
      if (client && typeof client.setOptIn === 'function') client.setOptIn(true);
      return next;
    }
    function optOut() { generation += 1; activeIdentity = null; optedIn = false; conflict = null; if (timer) { clearTimeout(timer); timer = null; } if (client && typeof client.setOptIn === 'function' && client.isOptedIn && client.isOptedIn()) client.setOptIn(false); }
    function enqueue(fn) { var run = queue.then(fn, fn); queue = run.catch(function () {}); return run; }
    function conflictError(message, state, rev) { return Object.assign(new Error(message), { conflict: true, state: clone(state || {}), revision: rev }); }
    function currentGeneration(g) { return !closed && g === generation && optedIn; }
    function guardedReplaceState(state, g) {
      if (!currentGeneration(g) || typeof o.replaceState !== 'function') return Promise.resolve({ stale: true });
      var result;
      try {
        // The adapter contract must check this guard immediately before mutating state.
        result = o.replaceState(clone(state), function () { return currentGeneration(g); });
      } catch (error) {
        return Promise.reject(error);
      }
      return Promise.resolve(result).then(function (ok) {
        if (!currentGeneration(g)) return { stale: true };
        if (ok === false) throw new Error('O andamento remoto não foi aplicado.');
        return { applied: true };
      });
    }
    function saveSnapshot(snapshot, expected) {
      requireOptIn(); var sent = clone(snapshot), g = generation;
      return Promise.resolve(client.saveLearningState(sent, expected)).then(function (result) {
        if (g !== generation || !optedIn) return { stale: true };
        if (result && result.conflict === true) { conflict = { localState: sent, remoteState: clone(result.state || {}), remoteRevision: result.revision }; return Promise.reject(conflictError('Conflito de versão; escolha local ou remoto.', result.state, result.revision)); }
        if (!result || result.saved !== true) throw new Error('Salvamento não confirmado pelo servidor.');
        revision = result.revision == null ? expected : result.revision;
        var current = same(localState(), sent);
        if (current && typeof o.onSaved === 'function') o.onSaved({ saved: true, revision: revision });
        if (!current && optedIn && !conflict) scheduleAutosave();
        return current ? { saved: true, revision: revision } : { saved: false, superseded: true, revision: revision };
      });
    }
    function fullSync() {
      requireOptIn();
      if (!client || typeof client.consentLearning !== 'function' || typeof client.getLearningState !== 'function' || typeof client.saveLearningState !== 'function') return Promise.reject(new Error('Sincronização não configurada.'));
      var g = generation;
      return enqueue(function () { if (g !== generation || !optedIn) return Promise.resolve({ stale: true }); return Promise.resolve(client.consentLearning()).then(function () { if (g !== generation) return { stale: true }; return client.getLearningState(); }).then(function (remote) {
        if (g !== generation) return { stale: true };
        var local = localState(), found = remote && remote.found === true, remoteState = found ? (remote.state || {}) : null;
        revision = found ? (remote.revision || 0) : 0;
        if (found && !hasGenuineLearningState(local)) {
          if (typeof o.replaceState !== 'function') return Promise.reject(new Error('Restauração local indisponível.'));
          return guardedReplaceState(remoteState, g).then(function (result) {
            if (result.stale) return result;
            if (same(localState(), remoteState)) {
              if (typeof o.onSaved === 'function') o.onSaved({ saved: true, restored: true, revision: revision });
            } else if (optedIn && !conflict) scheduleAutosave();
            return { restored: true, saved: true, revision: revision, courses: getCourses().length };
          });
        }
        if (found && !same(local, remoteState)) { conflict = { localState: local, remoteState: clone(remoteState), remoteRevision: revision }; return Promise.reject(conflictError('Há versões diferentes. Escolha qual manter.', remoteState, revision)); }
        return saveSnapshot(local, revision).then(function (result) { return result.stale || result.saved !== true ? result : { saved: true, revision: result.revision, courses: getCourses().length }; });
      }); });
    }
    function scheduleAutosave() { if (closed || !optedIn || conflict || timer) return; timer = setTimeout(function () { timer = null; flushAutosave(); }, Number(o.debounceMs) || 220); }
    function flushAutosave() { if (closed || !optedIn || conflict) return Promise.resolve({ skipped: true }); var g = generation; return enqueue(function () { if (g !== generation || !optedIn || conflict) return { stale: true }; return saveSnapshot(localState(), revision); }); }
    function onLearningChange(event) { var d = event && event.detail || {}; if (!closed && optedIn && d.requiresConsent !== true) scheduleAutosave(); }
    function resolveConflict(choice) {
      if (!conflict) return Promise.reject(new Error('Não há conflito pendente.'));
      var c = conflict, current = localState();
      if (choice === 'remote') {
        if (!same(current, c.localState)) return Promise.reject(new Error('O andamento local mudou; escolha novamente.'));
        if (typeof o.replaceState !== 'function') return Promise.reject(new Error('Restauração local indisponível.'));
        var g = generation;
        return guardedReplaceState(c.remoteState, g).then(function (result) { if (result.stale) return result; conflict = null; return { choice: 'remote' }; });
      }
      if (choice !== 'local') return Promise.reject(new Error('Escolha local ou remoto.'));
      return enqueue(function () { return saveSnapshot(localState(), c.remoteRevision).then(function (result) { conflict = null; return { choice: 'local', revision: result.revision }; }); });
    }
    var target = o.eventTarget || (typeof window !== 'undefined' ? window : null);
    if (target && target.addEventListener) target.addEventListener('euplus:learning-change', onLearningChange);
    function close() {
      if (closed) return;
      closed = true; optOut();
      if (target && target.removeEventListener) target.removeEventListener('euplus:learning-change', onLearningChange);
      if (client && typeof client.dispose === 'function') client.dispose();
    }
    return { isOptedIn: function () { return optedIn; }, optIn: optIn, setIdentity: setIdentity, optOut: optOut, syncAll: fullSync, flushAutosave: flushAutosave, resolveConflict: resolveConflict, close: close };
  }
  function mount(options) {
    var o = options || {}, root = o.root, client = o.client || null, store = accessStore(o.storage, o.frontId), coordinator = createCoordinator(o);
    if (!root || typeof root.appendChild !== 'function') throw new Error('root é obrigatório.');
    // Cópias legadas são preservadas; nunca as migre nem apague automaticamente.
    root.innerHTML = '';
    var doc = root.ownerDocument, panel = doc.createElement('section');
    panel.className = 'euplus-sync-panel euplus-access-panel'; panel.setAttribute('aria-labelledby', 'euplus-sync-title');
    panel.innerHTML = '<div class="euplus-sync-head"><div><p class="euplus-eyebrow">EU+ · acesso à trilha</p><h2 id="euplus-sync-title"></h2></div><span class="euplus-account-badge" data-badge hidden></span></div>' +
      '<p class="euplus-lead">Formação aberta, sem cobrança. O certificado não exige pagamento. Para acessar, confirme seu e-mail com um código de uso único.</p>' +
      '<p class="euplus-help">O código expira em 10 minutos e é de uso único. Se não chegar, confira o spam/lixo eletrônico e solicite outro após 60 segundos; o novo substitui o anterior.</p>' +
      '<p class="euplus-notice">O passe vale 60 dias a partir da primeira validação. Se perder a sessão enquanto estiver ativo, solicite e valide novo código para recuperar o acesso sem alterar o vencimento; depois de vencido, validar outro código inicia novo passe. Sem cadastro, Books, respostas, textos e progresso ficam somente nesta sessão; não enviamos novidades.</p>' +
      '<p class="euplus-notice euplus-register-benefit"><strong>Cadastro opcional:</strong> salve seu progresso, Books, respostas e textos na conta para retomar depois. Você também pode escolher, separadamente, receber novidades e novos materiais por e-mail.</p>' +
      '<div data-access-flow><form data-send><label>E-mail para receber o código<input name="email" type="email" autocomplete="email" maxlength="254" required></label><button type="submit" class="euplus-primary">Solicitar código</button></form>' +
      '<div class="euplus-form-actions" data-entry-choices><button type="button" class="euplus-secondary" data-action="use-existing-code">Já tenho um código</button><button type="button" class="euplus-secondary" data-action="existing-account">Já tenho cadastro? Entrar</button></div>' +
      '<form data-verify hidden><p class="euplus-help" data-verify-intro>Digite o e-mail usado no pedido e o código de 6 dígitos que você recebeu.</p><label>E-mail do código<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label>Código recebido<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label><div class="euplus-form-actions"><button type="submit" class="euplus-primary" data-verify-submit>Validar e liberar acesso</button><button type="button" class="euplus-secondary" data-action="resend-guest-code">Solicitar outro código</button><button type="button" class="euplus-secondary" data-action="request-account-code">Solicitar código de login</button><button type="button" class="euplus-secondary" data-action="back-to-access">Voltar</button></div></form></div>' +
      '<div data-options hidden><p data-access-summary class="euplus-status"></p><div class="euplus-form-actions"><button type="button" class="euplus-primary" data-action="temporary">Usar acesso temporário</button><button type="button" class="euplus-secondary" data-action="register">Criar conta para salvar progresso</button><button type="button" class="euplus-secondary" data-action="resume" hidden>Retomar minha conta</button></div></div>' +
      '<div data-temporary-reentry hidden><p class="euplus-status">Acesso temporário ativo. Escolha como salvar este andamento, sem perder o que já fez.</p><div class="euplus-form-actions"><button type="button" class="euplus-secondary" data-action="temporary-register">Criar conta</button><button type="button" class="euplus-secondary" data-action="temporary-resume">Retomar</button><button type="button" class="euplus-secondary" data-action="temporary-keep">Continuar temporário</button></div></div>' +
      '<form data-register hidden><h3>Cadastro opcional</h3><label>Primeiro nome<input name="firstName" autocomplete="given-name" maxlength="60" required></label><label>Cargo atual<input name="currentRole" maxlength="120" required></label><label>Cargo desejado<input name="desiredRole" maxlength="120" required></label><label>E-mail validado<input name="email" type="email" autocomplete="email" maxlength="254" required><span>Use o mesmo e-mail do código; ele será vinculado ao cadastro.</span></label><label>WhatsApp <span>(opcional)</span><input name="whatsapp" type="tel" autocomplete="tel" maxlength="30"></label><label class="euplus-consent-check"><input type="checkbox" name="saveProgress" required><span>Quero salvar meu progresso, Books, respostas e textos na conta.</span></label><label class="euplus-consent-check"><input type="checkbox" name="materialsOptIn"><span>Autorizo receber novidades por e-mail (opcional).</span></label><div class="euplus-form-actions"><button type="submit" class="euplus-primary">Criar cadastro</button><button type="button" class="euplus-secondary" data-action="cancel-register">Voltar</button></div></form>' +
      '<div data-account hidden><strong data-account-label></strong><label class="euplus-consent-check"><input type="checkbox" data-news><span>Autorizo receber novidades por e-mail (opcional).</span></label><button type="button" class="euplus-secondary" data-action="save-news">Salvar preferência</button><button type="button" class="euplus-secondary" data-action="logout">Sair da conta</button></div>' +
      '<div class="euplus-conflict" hidden><strong>Há versões diferentes do andamento.</strong><p>Nenhuma foi sobrescrita; escolha qual manter.</p><button type="button" class="euplus-secondary" data-action="keep-local">Manter este dispositivo</button><button type="button" class="euplus-secondary" data-action="keep-remote">Usar a conta</button></div><div class="euplus-status" data-status role="status" aria-live="polite"></div>';
    root.appendChild(panel);
    panel.querySelector('#euplus-sync-title').textContent = text(o.title || 'Acesso e andamento opcional', 120);
    var sendForm = panel.querySelector('[data-send]'), verifyForm = panel.querySelector('[data-verify]'), registerForm = panel.querySelector('[data-register]'), optionsBox = panel.querySelector('[data-options]'), temporaryReentry = panel.querySelector('[data-temporary-reentry]'), flow = panel.querySelector('[data-access-flow]'), accountBox = panel.querySelector('[data-account]'), status = panel.querySelector('[data-status]'), conflictBox = panel.querySelector('.euplus-conflict'), emailInput = sendForm.elements.email, accessToken = '', verifiedEmail = '', temporaryMode = false, registerOriginTemporary = false;
    var entryChoices = panel.querySelector('[data-entry-choices]'), verifyEmailInput = verifyForm.elements.email, resumeIntent = false;
    var accessDeadline = 0, accessTimer = null, accessEpoch = 0, destroyed = false;
    var MAX_TIMEOUT = 2147483647;
    var activeWindow = (o.window && o.window.addEventListener) ? o.window : (doc && doc.defaultView && doc.defaultView.addEventListener ? doc.defaultView : (typeof window !== 'undefined' ? window : null));
    function say(message, error) { status.textContent = escapeText(message); status.className = 'euplus-status' + (error ? ' is-error' : ''); }
    function dateLabel(value) { var d = new Date(value); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR'); }
    function clearAccessTimer() {
      if (accessTimer !== null) { clearTimeout(accessTimer); accessTimer = null; }
    }
    function restoreAccessForm() {
      flow.hidden = false; sendForm.hidden = false; entryChoices.hidden = false; verifyForm.hidden = true; optionsBox.hidden = true; temporaryReentry.hidden = true; registerForm.hidden = true; accountBox.hidden = true; conflictBox.hidden = true; temporaryMode = false; registerOriginTemporary = false; resumeIntent = false; verifiedEmail = '';
      if (verifyForm.reset) verifyForm.reset();
      if (registerForm.reset) registerForm.reset();
      panel.querySelector('[data-badge]').hidden = true;
    }
    function invalidateAccess(message) {
      if (destroyed) return;
      accessEpoch += 1; clearAccessTimer(); accessDeadline = 0;
      accessToken = ''; verifiedEmail = ''; store.clear(); coordinator.optOut(); clearClientSession(client);
      restoreAccessForm(); signalMode('locked', ''); say(message || 'Seu acesso expirou. Informe o e-mail para receber um novo código.');
    }
    function armAccessDeadline(expiresAt) {
      var deadline = Date.parse(expiresAt || '');
      if (!Number.isFinite(deadline)) { clearAccessTimer(); accessDeadline = 0; return; }
      accessDeadline = deadline; clearAccessTimer();
      function check() {
        accessTimer = null;
        if (destroyed || !accessDeadline) return;
        if (Date.now() >= accessDeadline) invalidateAccess('Seu acesso expirou. Informe o e-mail para receber um novo código.');
        else accessTimer = setTimeout(check, Math.min(accessDeadline - Date.now(), MAX_TIMEOUT));
      }
      check();
    }
    function checkAccessDeadline() {
      if (accessDeadline && Date.now() >= accessDeadline) invalidateAccess('Seu acesso expirou. Informe o e-mail para receber um novo código.');
    }
    function validAccessOperation(epoch) { var accountToken = client && typeof client.getSessionToken === 'function' ? client.getSessionToken() : ''; return !destroyed && epoch === accessEpoch && (!!accessToken || !!accountToken) && (!accessDeadline || Date.now() < accessDeadline); }
    function showOptions(result) {
      var r = obj(result);
      if (r.expiresAt) armAccessDeadline(r.expiresAt);
      flow.hidden = true; optionsBox.hidden = false; temporaryReentry.hidden = true; registerForm.hidden = true; accountBox.hidden = true; temporaryMode = false; registerOriginTemporary = false;
      panel.querySelector('[data-access-summary]').textContent = 'Passe válido até ' + (dateLabel(r.expiresAt) || '60 dias após a validação') + '. Renove com um novo código; não há cobrança.';
      panel.querySelector('[data-action="resume"]').hidden = false;
      panel.querySelector('[data-badge]').hidden = false; panel.querySelector('[data-badge]').textContent = 'Acesso temporário';
    }
    function signalMode(mode, expiresAt, isNew, identityKey) {
      var detail = { mode: mode, frontId: o.frontId, expiresAt: expiresAt || '', isNewAccount: isNew === true, identityKey: text(identityKey, 4096) };
      if (typeof o.onAccessModeChanged === 'function') o.onAccessModeChanged(detail);
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        var ev; try { ev = new CustomEvent('euplus:access-mode-changed', { detail: detail }); } catch (_) { ev = doc.createEvent('CustomEvent'); ev.initCustomEvent('euplus:access-mode-changed', false, false, detail); }
        window.dispatchEvent(ev);
      }
    }
    function enterTemporary() {
      coordinator.optOut(); client.setOptIn(false); accountBox.hidden = true; optionsBox.hidden = true; registerForm.hidden = true; temporaryReentry.hidden = false; temporaryMode = true; registerOriginTemporary = false;
      panel.querySelector('[data-badge]').hidden = false; panel.querySelector('[data-badge]').textContent = 'Acesso temporário';
      say('Acesso liberado. Progresso só nesta sessão.'); signalMode('temporary', accessDeadline ? new Date(accessDeadline).toISOString() : '');
    }
    function activateAccount(result, isNew) {
      var a = obj(result), expiresAt = a.expiresAt || (store.read() || {}).expiresAt;
      armAccessDeadline(expiresAt);
      if (accessDeadline && Date.now() >= accessDeadline) return invalidateAccess();
      var identityKey = text(a.accountId || a.accountEmail || a.email || (client && typeof client.getSessionToken === 'function' ? client.getSessionToken() : ''), 4096);
      if (!identityKey) { say('Conta ativa sem identidade verificável.', true); return; }
      coordinator.setIdentity(identityKey);
      flow.hidden = true;
      panel.querySelector('[data-badge]').hidden = false; panel.querySelector('[data-badge]').textContent = 'Cadastro ativo';
      optionsBox.hidden = true; temporaryReentry.hidden = true; registerForm.hidden = true; accountBox.hidden = false; temporaryMode = false; registerOriginTemporary = false;
      panel.querySelector('[data-account-label]').textContent = 'Conta ativa. Books, respostas e textos serão salvos após a sincronização.';
      signalMode('account', expiresAt, isNew, identityKey); say(isNew ? 'Cadastro criado; verificando sincronização…' : 'Cadastro retomado; verificando andamento salvo…');
      var operationEpoch = accessEpoch;
      Promise.resolve(client.getContactMaterialsConsent()).then(function (r) { if (validAccessOperation(operationEpoch)) panel.querySelector('[data-news]').checked = obj(r).consented === true; }).catch(function () { if (validAccessOperation(operationEpoch)) panel.querySelector('[data-news]').checked = false; });
      coordinator.syncAll().then(function (r) { if (!validAccessOperation(operationEpoch)) return; if (r && r.saved) say(isNew ? 'Cadastro criado e andamento sincronizado.' : 'Cadastro retomado e andamento sincronizado.'); }).catch(function (e) { if (!validAccessOperation(operationEpoch)) return; if (e && e.conflict) { conflictBox.hidden = false; say('Há versões diferentes. Escolha qual manter.', true); } else say('Cadastro ativo; sincronização não confirmada: ' + errorText(e), true); });
    }
    function openVerifyForm(wantsResume, initialEmail) {
      resumeIntent = wantsResume === true;
      panel.querySelector('[data-action="request-account-code"]').hidden = !resumeIntent;
      panel.querySelector('[data-action="resend-guest-code"]').hidden = resumeIntent;
      flow.hidden = false; sendForm.hidden = true; entryChoices.hidden = true; verifyForm.hidden = false;
      optionsBox.hidden = true; registerForm.hidden = true; accountBox.hidden = true;
      verifyEmailInput.value = text(initialEmail || emailInput.value, 254).toLowerCase();
      verifyForm.elements.code.value = '';
      panel.querySelector('[data-verify-intro]').textContent = resumeIntent
        ? 'Entre com o e-mail do seu cadastro e o código de uso único que você já recebeu.'
        : 'Digite o e-mail usado para solicitar o código e o código de 6 dígitos que você já recebeu.';
      panel.querySelector('[data-verify-submit]').textContent = resumeIntent
        ? 'Validar código e retomar meu cadastro'
        : 'Validar e liberar acesso';
      if (verifyEmailInput.value) verifyForm.elements.code.focus(); else verifyEmailInput.focus();
    }
    sendForm.addEventListener('submit', function (event) {
      event.preventDefault(); var email = text(emailInput.value, 254).toLowerCase();
      if (!validEmail(email)) return say('Confira o endereço de e-mail.', true);
      if (!client || !client.isEnabled) return say('Acesso não configurado nesta cópia.', true);
      say('Enviando o código…');
      var operationEpoch = accessEpoch;
      client.requestCourseAccessCode(email).then(function () { if (!validAccessOperation(operationEpoch) && operationEpoch !== accessEpoch) return; verifiedEmail = email; openVerifyForm(false, email); say('Código enviado. Digite o código que você recebeu.'); }).catch(function (e) { if (operationEpoch === accessEpoch && !destroyed) say('Não foi possível enviar o código: ' + errorText(e), true); });
    });
    verifyForm.addEventListener('submit', function (event) {
      event.preventDefault(); var email = text(verifyEmailInput.value, 254).toLowerCase(), code = text(verifyForm.elements.code.value, 12).replace(/\s/g, '');
      if (!validEmail(email)) return say('Confira o endereço de e-mail.', true);
      if (!client || !client.isEnabled) return say('Acesso não configurado nesta cópia.', true);
      verifiedEmail = email;
      say('Validando o código…');
      var operationEpoch = accessEpoch;
      var confirm = confirmReceivedCode(client, email, code, resumeIntent);
      confirm.then(function (r) { if (!validAccessOperation(operationEpoch) && operationEpoch !== accessEpoch) return; if (resumeIntent) { resumeIntent = false; activateAccount(r, false); return; } var result = obj(r); if (!result.accessToken) throw new Error('O servidor não retornou a chave temporária.'); accessToken = result.accessToken; store.write({ accessToken: accessToken, expiresAt: result.expiresAt || '' }); showOptions(result); resumeIntent = false; say('E-mail validado. Escolha como continuar.'); }).catch(function (e) { if (operationEpoch === accessEpoch && !destroyed) say('Código não validado: ' + errorText(e), true); });
    });
    function openRegister(fromTemporary) { registerOriginTemporary = fromTemporary === true; optionsBox.hidden = true; temporaryReentry.hidden = true; registerForm.hidden = false; if (verifiedEmail) registerForm.elements.email.value = verifiedEmail; registerForm.elements.firstName.focus(); }
    function resumeAccount() { openVerifyForm(true, verifiedEmail || emailInput.value); say('Solicite um novo código de login para retomar sua conta.'); }
    panel.querySelector('[data-action="use-existing-code"]').addEventListener('click', function () { openVerifyForm(false, emailInput.value); });
    panel.querySelector('[data-action="existing-account"]').addEventListener('click', function () { openVerifyForm(true, emailInput.value); });
    panel.querySelector('[data-action="request-account-code"]').addEventListener('click', function () { var email = text(verifyEmailInput.value, 254).toLowerCase(); if (!validEmail(email)) return say('Confira o endereço de e-mail.', true); openVerifyForm(true, email); verifiedEmail = email; say('Enviando o código de login…'); client.requestEmailCode(email).then(function (r) { say(text(obj(r).message, 200) || 'Se houver uma conta para esse e-mail, enviaremos um código válido por 10 minutos. Se já recebeu um código, digite-o sem pedir outro.'); }).catch(function (e) { say('Não foi possível enviar o código: ' + errorText(e), true); }); });
    panel.querySelector('[data-action="resend-guest-code"]').addEventListener('click', function () { var email = text(verifyEmailInput.value, 254).toLowerCase(), button = this; if (!validEmail(email)) return say('Confira o endereço de e-mail.', true); if (!client || !client.isEnabled) return say('Acesso não configurado nesta cópia.', true); button.disabled = true; say('Solicitando outro código…'); var operationEpoch = accessEpoch; client.requestCourseAccessCode(email).then(function () { if (operationEpoch !== accessEpoch || destroyed) return; verifiedEmail = email; verifyForm.elements.code.value = ''; say('Novo código enviado. Ele substitui o anterior; digite-o. Confira o spam se necessário.'); }).catch(function (e) { if (operationEpoch === accessEpoch && !destroyed) say('Não foi possível solicitar outro código: ' + errorText(e), true); }).then(function () { button.disabled = false; }); });
    panel.querySelector('[data-action="back-to-access"]').addEventListener('click', function () {
      var enteredEmail = verifyEmailInput.value;
      restoreAccessForm();
      if (enteredEmail) emailInput.value = enteredEmail;
      say('');
    });
    panel.querySelector('[data-action="temporary"]').addEventListener('click', enterTemporary);
    panel.querySelector('[data-action="register"]').addEventListener('click', function () { openRegister(false); });
    panel.querySelector('[data-action="temporary-register"]').addEventListener('click', function () { openRegister(true); });
    panel.querySelector('[data-action="temporary-resume"]').addEventListener('click', resumeAccount);
    panel.querySelector('[data-action="temporary-keep"]').addEventListener('click', function () { if (temporaryMode) say('Continuando com acesso temporário. Seu andamento permanece nesta sessão.'); });
    panel.querySelector('[data-action="cancel-register"]').addEventListener('click', function () { registerForm.hidden = true; if (registerOriginTemporary && temporaryMode) { temporaryReentry.hidden = false; } else { optionsBox.hidden = false; } registerOriginTemporary = false; });
    registerForm.addEventListener('submit', function (event) {
      event.preventDefault(); if (!registerForm.elements.saveProgress.checked) return say('Marque o consentimento para salvar o andamento.', true);
      var profile = sanitizeProfile({ firstName: registerForm.elements.firstName.value, currentRole: registerForm.elements.currentRole.value, desiredRole: registerForm.elements.desiredRole.value, email: registerForm.elements.email.value, whatsapp: registerForm.elements.whatsapp.value });
      if (!validProfile(profile)) return say('Preencha o nome e os dois cargos.', true);
      say('Criando seu cadastro…');
      var operationEpoch = accessEpoch;
      client.registerAccount(accessToken, profile, true, registerForm.elements.materialsOptIn.checked).then(function (r) {
        if (!validAccessOperation(operationEpoch)) return;
        activateAccount(r, true);
        if (!registerForm.elements.materialsOptIn.checked) return;
        return client.setContactMaterialsConsent(true).then(function () { if (validAccessOperation(operationEpoch)) say('Conta criada. Preferência registrada; envios ainda não estão configurados.'); }).catch(function (e) { if (validAccessOperation(operationEpoch)) say('Conta criada; não foi possível registrar a preferência: ' + errorText(e), true); });
      }).catch(function (e) { if (operationEpoch === accessEpoch && !destroyed) say('Não foi possível concluir o cadastro: ' + errorText(e), true); });
    });
    panel.querySelector('[data-action="resume"]').addEventListener('click', resumeAccount);
    panel.querySelector('[data-action="save-news"]').addEventListener('click', function () { var consent = panel.querySelector('[data-news]').checked, operationEpoch = accessEpoch; say('Salvando sua preferência…'); client.setContactMaterialsConsent(consent).then(function () { if (validAccessOperation(operationEpoch)) say(consent ? 'Autorização registrada; envios ainda não estão configurados.' : 'Autorização removida.'); }).catch(function (e) { if (validAccessOperation(operationEpoch)) say('Preferência não salva: ' + errorText(e), true); }); });
    panel.querySelector('[data-action="logout"]').addEventListener('click', function () {
      invalidateAccess('Você saiu da conta. Informe o e-mail para receber um novo código.');
    });
    panel.querySelector('[data-action="keep-local"]').addEventListener('click', function () { var operationEpoch = accessEpoch; say('Salvando andamento deste dispositivo…'); coordinator.resolveConflict('local').then(function () { if (!validAccessOperation(operationEpoch)) return; conflictBox.hidden = true; say('Andamento deste dispositivo salvo na conta.'); }).catch(function (e) { if (validAccessOperation(operationEpoch)) say('Não foi possível salvar: ' + errorText(e), true); }); });
    panel.querySelector('[data-action="keep-remote"]').addEventListener('click', function () { var operationEpoch = accessEpoch; say('Aplicando andamento da conta…'); coordinator.resolveConflict('remote').then(function () { if (!validAccessOperation(operationEpoch)) return; conflictBox.hidden = true; say('Andamento da conta aplicado.'); }).catch(function (e) { if (validAccessOperation(operationEpoch)) say('Não foi possível aplicar: ' + errorText(e), true); }); });
    o.onSaved = function (result) {
      if (!result || result.saved !== true) return;
      var message = result.restored === true ? 'Andamento recuperado da conta.' : 'Andamento salvo na conta.';
      say(message);
      var saveStatus = doc.getElementById('save-status');
      if (saveStatus) saveStatus.textContent = message;
    };
    function onAccessActivity() { checkAccessDeadline(); }
    if (activeWindow) { activeWindow.addEventListener('visibilitychange', onAccessActivity); activeWindow.addEventListener('focus', onAccessActivity); }
    var saved = store.read();
    if (saved && saved.accessToken && client && client.isEnabled) {
      accessToken = saved.accessToken; say('Verificando acesso temporário…');
      if (isExpiredAccessError(null, saved)) {
        invalidateAccess();
      } else {
        armAccessDeadline(saved.expiresAt);

        client.validateCourseAccess(accessToken).then(function (r) {
          if (accessEpoch !== 0 || destroyed) return;
          if (obj(r).valid === true && (!accessDeadline || Date.now() < accessDeadline)) { store.write({ accessToken: accessToken, expiresAt: r.expiresAt || saved.expiresAt }); showOptions(r); say('Acesso validado. Escolha como continuar.'); }
          else invalidateAccess();
        }).catch(function (error) {
          if (accessEpoch !== 0 || destroyed) return;
          if (isExpiredAccessError(error, saved)) invalidateAccess();
          else say('Não foi possível validar o acesso. Tente novamente.');
        });
      }
    }
    return { coordinator: coordinator, panel: panel, access: store, destroy: function () { if (destroyed) return; destroyed = true; clearAccessTimer(); accessDeadline = 0; if (activeWindow) { activeWindow.removeEventListener('visibilitychange', onAccessActivity); activeWindow.removeEventListener('focus', onAccessActivity); } coordinator.close(); panel.remove(); } };
  }
  return { confirmReceivedCode: confirmReceivedCode, FRONTS: FRONTS, LEGACY_SESSION_KEY: LEGACY_SESSION_KEY, ACCESS_KEY_PREFIX: ACCESS_KEY_PREFIX, courseId: courseId, sanitizeProfile: sanitizeProfile, validProfile: validProfile, hasGenuineLearningState: hasGenuineLearningState, mergeRemoteFlags: mergeRemoteFlags, accessStore: accessStore, createCoordinator: createCoordinator, mount: mount };
});
