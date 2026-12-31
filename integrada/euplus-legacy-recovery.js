(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusLegacyRecovery = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FRONTS = new Set(['empreender', 'negocio', 'gestor', 'vida', 'missao']);
  const REQUIRED_KEYS = ['modules', 'books', 'assessments', 'certificates', 'profile', 'journey'];
  const MAX_JSON_CHARS = 2 * 1024 * 1024;
  const MAX_DEPTH = 32;
  const MAX_KEYS = 10000;
  const MAX_ARRAY = 10000;
  function own(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function keyFor(frontId) {
    const front = String(frontId || '').trim().toLowerCase();
    if (!FRONTS.has(front)) throw new Error('Frente inválida.');
    return { front, key: `euplus.${front}.progress.v1` };
  }
  function inspect(value, depth, seen) {
    if (depth > MAX_DEPTH) throw new Error('Estado excede o limite de profundidade.');
    if (value && typeof value === 'object') {
      if (seen.has(value)) throw new Error('Estado JSON circular.');
      seen.add(value);
      if (Array.isArray(value)) {
        if (value.length > MAX_ARRAY) throw new Error('Estado excede o limite de itens.');
        value.forEach((item) => inspect(item, depth + 1, seen));
      } else {
        const keys = Object.keys(value);
        if (keys.length > MAX_KEYS) throw new Error('Estado excede o limite de chaves.');
        keys.forEach((key) => inspect(value[key], depth + 1, seen));
      }
      seen.delete(value);
    }
  }
  function validateState(value) {
    if (!object(value)) throw new Error('Estado legado deve ser um objeto JSON.');
    inspect(value, 0, new Set());
    for (const key of REQUIRED_KEYS) if (!own(value, key) || !object(value[key])) throw new Error(`Estado legado inválido: ${key} obrigatório.`);
    return value;
  }
  function parseStored(raw) {
    if (typeof raw !== 'string' || raw.length === 0) throw new Error('Nenhuma cópia legada encontrada.');
    if (raw.length > MAX_JSON_CHARS) throw new Error('Cópia legada excede o limite permitido.');
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { throw new Error('A cópia legada contém JSON inválido.'); }
    return validateState(parsed);
  }
  function modeValue(getMode) {
    const mode = typeof getMode === 'function' ? getMode() : getMode;
    if (typeof mode === 'string') return { mode, accountActive: /account|conta|authenticated|autenticad/i.test(mode) };
    const safe = object(mode) ? mode : {};
    return { ...safe, mode: safe.mode, accountActive: safe.accountActive === true || safe.authenticated === true || safe.mode === 'account' || safe.mode === 'conta' };
  }
  function isTemporary(getMode) { const mode = modeValue(getMode); return mode.mode === 'temporary' && mode.accountActive !== true; }
  function downloadJSON(payload, filename, download) {
    if (typeof download === 'function') return download(payload, filename);
    if (typeof document === 'undefined' || !document.createElement) return false;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0); return true;
  }

  function createLegacyRecovery(options) {
    const opts = options || {};
    const { front, key } = keyFor(opts.frontId);
    if (!opts.storage || typeof opts.storage.getItem !== 'function') throw new Error('storage.getItem obrigatório.');
    if (typeof opts.getState !== 'function' || typeof opts.replaceState !== 'function' || typeof opts.normalizeLegacy !== 'function') throw new Error('getState, replaceState e normalizeLegacy são obrigatórios.');
    let confirmed = false, original = null, normalized = null;
    function requireConfirmed() { if (!confirmed) throw new Error('Confirmação explícita necessária antes de ler a cópia.'); }
    function confirm(consent) {
      if (consent !== true) { reset(); return { confirmed: false, cancelled: true }; }
      if (!isTemporary(opts.getMode)) throw new Error('Recuperação disponível somente no modo temporário.');
      confirmed = true; return { confirmed: true };
    }
    function read() {
      requireConfirmed();
      if (!isTemporary(opts.getMode)) throw new Error('Recuperação disponível somente no modo temporário.');
      const raw = opts.storage.getItem(key);
      original = clone(parseStored(raw));
      normalized = validateState(opts.normalizeLegacy(clone(original)));
      return { front, key, state: clone(normalized) };
    }
    function exportOriginal(download) { requireConfirmed(); if (!original) read(); return downloadJSON(clone(original), `euplus-${front}-legacy-original.json`, download || opts.download); }
    function exportCurrent(download) { requireConfirmed(); const current = validateState(clone(opts.getState())); return downloadJSON(current, `euplus-${front}-session-current.json`, download || opts.download); }
    function replace() {
      requireConfirmed();
      if (!normalized) read();
      if (!isTemporary(opts.getMode)) throw new Error('Recuperação disponível somente no modo temporário.');
      const result = opts.replaceState(clone(normalized));
      if (result === false) throw new Error('O estado local não foi substituído.');
      return { replaced: true, originalPreserved: true, mode: 'temporary' };
    }
    function inspectState() { requireConfirmed(); return normalized ? clone(normalized) : null; }
    function reset() { confirmed = false; original = null; normalized = null; }
    return Object.freeze({ front, key, confirm, read, inspectState, exportOriginal, exportCurrent, replace, reset, get confirmed() { return confirmed; } });
  }

  function mountLegacyRecovery(options) {
    const opts = options || {}; const root = opts.root || (typeof document !== 'undefined' && document.querySelector('[data-euplus-legacy-recovery]'));
    if (!root) throw new Error('Elemento raiz da recuperação não encontrado.');
    const recovery = createLegacyRecovery(opts);
    root.innerHTML = `<button type="button" data-open class="legacy-recovery-opener">Já estudou em uma versão anterior? Recuperar cópia local</button><section class="euplus-legacy-recovery" aria-labelledby="euplus-legacy-title" hidden>
      <h2 id="euplus-legacy-title">Recuperar andamento desta frente</h2>
      <p>Esta ferramenta só lê a cópia local após sua confirmação. Não envia nada e não lê outras frentes.</p>
      <label><input type="checkbox" data-consent> Confirmo que esta cópia é minha e quero lê-la neste dispositivo.</label>
      <div><button type="button" data-read disabled>Continuar e ler a cópia</button> <button type="button" data-cancel>Cancelar</button></div>
      <p data-status role="status"></p><div data-actions hidden>
        <button type="button" data-export-original>Exportar cópia antiga</button>
        <button type="button" data-export-current>Exportar sessão atual</button>
        <button type="button" data-replace>Substituir estado atual</button>
      </div>
      <p data-warning hidden>A substituição ocorre apenas na sessão temporária, não apaga a origem e não sincroniza. Confirme novamente para substituir.</p>
      <button type="button" data-confirm-replace hidden>Confirmar substituição</button>
    </section>`;
    const $ = (selector) => root.querySelector(selector);
    const panel = root.querySelector('.euplus-legacy-recovery');
    const opener = $('[data-open]');
    const consent = $('[data-consent]'), readButton = $('[data-read]'), status = $('[data-status]'), actions = $('[data-actions]'), warning = $('[data-warning]'), confirmReplace = $('[data-confirm-replace]');
    function hideForMode() { root.hidden = !isTemporary(opts.getMode); if (root.hidden) resetUI(false); }
    function resetUI(showMessage) { recovery.reset(); consent.checked = false; readButton.disabled = true; actions.hidden = true; warning.hidden = true; confirmReplace.hidden = true; panel.hidden = true; opener.hidden = false; status.textContent = showMessage ? 'Cancelado. A cópia lida foi descartada; nenhuma substituição foi feita.' : ''; }
    opener.addEventListener('click', () => { panel.hidden = false; opener.hidden = true; consent.focus(); });
    function setMode() { hideForMode(); }
    consent.addEventListener('change', () => { readButton.disabled = !consent.checked; });
    $('[data-cancel]').addEventListener('click', () => resetUI(true));
    readButton.addEventListener('click', () => { try { recovery.confirm(consent.checked); if (!consent.checked) return; recovery.read(); actions.hidden = false; status.textContent = 'Cópia lida e validada. O conteúdo permanece oculto nesta tela.'; } catch (error) { status.textContent = error.message; } });
    $('[data-export-original]').addEventListener('click', () => { try { recovery.exportOriginal(); status.textContent = 'Cópia antiga exportada.'; } catch (error) { status.textContent = error.message; } });
    $('[data-export-current]').addEventListener('click', () => { try { recovery.exportCurrent(); status.textContent = 'Sessão atual exportada.'; } catch (error) { status.textContent = error.message; } });
    $('[data-replace]').addEventListener('click', () => { warning.hidden = false; confirmReplace.hidden = false; });
    confirmReplace.addEventListener('click', () => { try { recovery.replace(); status.textContent = 'Estado substituído somente na sessão temporária; a cópia original foi preservada.'; } catch (error) { status.textContent = error.message; } });
    const eventTarget = opts.eventTarget || (typeof window !== 'undefined' ? window : null);
    const mountedFront = recovery.front;
    if (eventTarget && eventTarget.addEventListener) eventTarget.addEventListener('euplus:access-mode-changed', (event) => { const detail = event && event.detail || {}; if (!detail.frontId || detail.frontId === mountedFront) { resetUI(false); hideForMode(); } });
    hideForMode();
    return { recovery, root, setMode };
  }
  return { FRONTS: Array.from(FRONTS), REQUIRED_KEYS, MAX_JSON_CHARS, keyFor, validateState, parseStored, createLegacyRecovery, mountLegacyRecovery };
});
