(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusCourseClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CHANNEL = 'euplus-course-v1';
  const FRONTS = new Set(['empreender', 'negocio', 'gestor', 'vida', 'missao']);
  // Exact HTTPS origins accepted by the Apps Script bridge.
  const DEFAULT_BRIDGE_ORIGIN = 'https://script.google.com';
  const AUTH_ACTIONS = new Set(['mfRequestCourseAccessCode', 'mfVerifyCourseAccessCode', 'mfValidateCourseAccess', 'mfRegisterAccount', 'mfResumeAccount']);
  const PROFILE_KEYS = ['firstName', 'currentRole', 'desiredRole', 'email', 'whatsapp'];
  const PROGRESS_KEYS = ['modules', 'books', 'miniProva'];
  const DELETE_CONFIRMATION = 'APAGAR MULTIFRENTE';
  const ACTIONS = new Set([
    'mfRequestCourseAccessCode', 'mfVerifyCourseAccessCode', 'mfValidateCourseAccess', 'mfRegisterAccount', 'mfResumeAccount', 'mfLoad',
    'mfSaveStudentProfile', 'mfGetStudentProfile', 'mfGetContactMaterialsConsent', 'mfSetContactMaterialsConsent', 'mfSaveCourseProgress',
    'mfGetCourseProgress', 'mfConsentLearning', 'mfGetLearningState', 'mfSaveLearningState', 'mfIssueCourseCertificate', 'mfValidateCourseCertificate', 'mfDeleteMultiFrontData'
  ]);

  function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  function cleanString(value, max) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
  function validFront(frontId) { return FRONTS.has(String(frontId || '').trim().toLowerCase()); }
  function boolMap(value, allowFinal) {
    const source = object(value);
    const result = {};
    Object.keys(source).forEach((key) => {
      const numeric = /^\d+$/.test(key);
      if ((numeric || (allowFinal && key === 'final')) && source[key] === true) {
        result[numeric ? String(Number(key)) : key] = true;
      }
    });
    return result;
  }
  function whitelistProfile(profile) {
    const source = object(profile);
    const result = {};
    PROFILE_KEYS.forEach((key) => { result[key] = cleanString(source[key], key === 'email' ? 254 : 160); });
    return result;
  }
  function whitelistProgress(progress) {
    const source = object(progress);
    function flags(value, key) {
      const result = {};
      Object.keys(object(value)).forEach((id) => {
        const entry = object(value[id]);
        if (/^\d+$/.test(id) && entry[key] === true) result[String(Number(id))] = { [key]: true };
      });
      return result;
    }
    const assessments = {};
    Object.keys(object(source.avaliacoes || source.miniProva)).forEach((id) => {
      const entry = object((source.avaliacoes || source.miniProva)[id]);
      if (id === 'mini-prova' && (entry.concluida === true || entry === true)) assessments[id] = { concluida: true };
    });
    const result = { modulos: flags(source.modulos || source.modules, 'concluido'), books: flags(source.books, 'concluido'), avaliacoes: assessments };
    if (source.gestorProfileComplete === true) result.gestorProfileComplete = true;
    return result;
  }
  function validCourse(courseId) { return cleanString(courseId, 120).length > 0; }
  function payloadBase(sessionToken, frontId, courseId) {
    return { sessionToken: cleanString(sessionToken, 240), frontId: cleanString(frontId, 40), courseId: cleanString(courseId, 120) };
  }
  function allowedHttpsOrigin(url, base) {
    let parsed;
    try { parsed = new URL(url, base || 'https://localhost/'); } catch (_) { return ''; }
    return parsed.protocol === 'https:' ? parsed.origin : '';
  }
  function exactOrigin(value, base) {
    const origin = allowedHttpsOrigin(value, base);
    return origin || '';
  }
  function descendantWindow(root, candidate) {
    if (!root || !candidate || candidate === root) return false;
    const seen = [];
    function walk(parent) {
      if (!parent || seen.indexOf(parent) >= 0) return false;
      seen.push(parent);
      let length;
      try { length = Number(parent.length); } catch (_) { return false; }
      if (!Number.isFinite(length) || length < 0 || length > 100) return false;
      for (let i = 0; i < length; i += 1) {
        let child;
        try { child = parent.frames[i]; } catch (_) { continue; }
        if (child === candidate) return true;
        if (walk(child)) return true;
      }
      return false;
    }
    return walk(root);
  }
  function leafWindow(candidate) {
    try { return Number(candidate.length) === 0; } catch (_) { return false; }
  }

  function createTransport(options) {
    const settings = Object.assign({ enabled: false, bridgeUrl: '', bridgeOrigin: '', timeoutMs: 12000, authTimeoutMs: 60000, window: null, document: null }, options || {});
    const hostWindow = settings.window || (typeof window !== 'undefined' ? window : null);
    const doc = settings.document || (typeof document !== 'undefined' ? document : null);
    const configuredOrigin = exactOrigin(settings.bridgeOrigin || settings.bridgeUrl, hostWindow && hostWindow.location && hostWindow.location.href);
    const enabled = settings.enabled === true && configuredOrigin !== '';
    let frame = null;
    let sequence = 0;
    let listener;
    let readyState = 'idle';
    let observedOrigin = '';
    let responseFrame = null;
    let readyResolve;
    let readyReject;
    let readyPromise;
    const pending = new Map();

    function rejectAll(error) {
      pending.forEach((item) => { clearTimeout(item.timer); item.reject(error); });
      pending.clear();
    }
    function failReady(error) {
      if (readyState !== 'pending') return;
      readyState = 'failed';
      if (readyReject) readyReject(error);
      readyResolve = readyReject = null;
      rejectAll(error);
    }
    function startFrame() {
      if (frame || !enabled) return;
      frame = doc.createElement('iframe');
      frame.title = 'EU+ sincronização opcional';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.display = 'none';
      frame.src = settings.bridgeUrl;
      readyState = 'pending';
      readyPromise = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
      (doc.body || doc.documentElement).appendChild(frame);
    }
    function ensureReady() {
      startFrame();
      if (readyState === 'ready') return Promise.resolve(observedOrigin);
      if (readyState === 'failed') return Promise.reject(new Error('A ponte EU+ não ficou pronta.'));
      return readyPromise;
    }
    function cancelPending(reason) { rejectAll(reason || new Error('Operação invalidada.')); }
    function dispose() {
      if (hostWindow && listener) hostWindow.removeEventListener('message', listener);
      const error = new Error('Ponte encerrada.');
      if (readyState === 'pending') failReady(error);
      else rejectAll(error);
      readyState = 'closed';
      if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
      frame = null; responseFrame = null;
    }
    function request(action, payload) {
      if (!enabled) return Promise.reject(new Error('Sincronização desabilitada: nenhuma rede ou iframe foi usado.'));
      if (!ACTIONS.has(action)) return Promise.reject(new Error('Ação não permitida.'));
      if (!hostWindow || !doc || typeof hostWindow.addEventListener !== 'function') return Promise.reject(new Error('Ambiente de ponte indisponível.'));
      const requestId = 'mf-' + (++sequence) + '-' + Date.now();
      const requestTimeoutMs = Math.max(1, Number(AUTH_ACTIONS.has(action) ? settings.authTimeoutMs : settings.timeoutMs) || (AUTH_ACTIONS.has(action) ? 60000 : 12000));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const error = new Error('Tempo esgotado na ponte EU+.');
          if (readyState === 'pending') failReady(error);
          else { pending.delete(requestId); reject(error); }
        }, requestTimeoutMs);
        pending.set(requestId, { resolve, reject, timer });
        ensureReady().then((targetOrigin) => {
          const item = pending.get(requestId);
          if (!item) return;
          if (!frame || readyState !== 'ready' || targetOrigin !== observedOrigin) {
            clearTimeout(item.timer); pending.delete(requestId); item.reject(new Error('Ponte EU+ inválida.')); return;
          }
          try {
            if (!responseFrame || !descendantWindow(frame.contentWindow, responseFrame)) throw new Error('Fonte da ponte não é descendente do iframe criado.');
            responseFrame.postMessage({ channel: CHANNEL, type: 'request', requestId, action, payload }, targetOrigin);
          } catch (error) {
            clearTimeout(item.timer); pending.delete(requestId); item.reject(error);
          }
        }).catch(() => {});
      });
    }
    if (enabled && hostWindow) {
      listener = function (event) {
        const data = event && event.data;
        if (!frame || !event || !event.source || !descendantWindow(frame.contentWindow, event.source) || !leafWindow(event.source)) return;
        if (!data || data.channel !== CHANNEL) return;
        if (data.type === 'ready') {
          if (readyState !== 'pending' || event.origin !== configuredOrigin) return;
          responseFrame = event.source;
          observedOrigin = configuredOrigin;
          readyState = 'ready';
          if (readyResolve) readyResolve(observedOrigin);
          readyResolve = readyReject = null;
          return;
        }
        if (data.type !== 'response' || typeof data.requestId !== 'string') return;
        if (readyState !== 'ready' || event.origin !== observedOrigin) return;
        const item = pending.get(data.requestId);
        if (!item) return;
        clearTimeout(item.timer); pending.delete(data.requestId);
        if (data.ok === true) item.resolve(data.result);
        else item.reject(new Error(cleanString(data.error && data.error.message || data.error, 500) || 'Falha na ponte EU+.'));
      };
      hostWindow.addEventListener('message', listener);
    }
    function getResponseFrame() { return responseFrame; }
    return { enabled, request, cancelPending, dispose, hasFrame: () => Boolean(frame), getTargetOrigin: () => observedOrigin, getResponseFrame };
  }

  function createClient(options) {
    const settings = Object.assign({ enabled: false, bridgeUrl: '', frontId: '', sessionToken: '', consent: false }, options || {});
    if (!validFront(settings.frontId)) throw new Error('frontId deve ser uma das cinco frentes EU+: empreender, negocio, gestor, vida ou missao.');
    const transport = createTransport(settings);
    let optIn = settings.consent === true;
    let sessionToken = optIn ? cleanString(settings.sessionToken, 240) : '';
    let accountState = null;
    let sessionGeneration = 0;
    function requireOptIn() { if (!optIn) throw new Error('Opt-in explícito necessário antes de sincronizar.'); }
    function call(action, payload) { requireOptIn(); return transport.request(action, payload); }
    function coursePayload(courseId) {
      if (!validCourse(courseId)) throw new Error('courseId obrigatório.');
      return payloadBase(sessionToken, settings.frontId, courseId);
    }
    function setOptIn(value) {
      optIn = value === true;
      if (!optIn) {
        sessionGeneration += 1;
        transport.cancelPending(new Error('Sessão invalidada.'));
        sessionToken = '';
        accountState = null;
      }
      return optIn;
    }
    function setSessionToken(token, state) {
      requireOptIn();
      sessionGeneration += 1;
      transport.cancelPending(new Error('Identidade alterada.'));
      sessionToken = cleanString(token, 240);
      if (state && typeof state === 'object') accountState = state;
      return sessionToken;
    }
    function clearSession() {
      sessionGeneration += 1;
      transport.cancelPending(new Error('Sessão encerrada.'));
      sessionToken = '';
      accountState = null;
    }
    function rememberAccount(result, generation) {
      if (generation !== sessionGeneration) return result;
      sessionToken = cleanString(result && result.sessionToken, 240) || sessionToken;
      if (result && result.state && typeof result.state === 'object') accountState = result.state;
      return result;
    }
    function requestCourseAccessCode(email) {
      const clean = cleanString(email, 254).toLowerCase();
      if (!clean) return Promise.reject(new Error('Informe seu e-mail.'));
      return transport.request('mfRequestCourseAccessCode', { email: clean, frontId: settings.frontId });
    }
    function verifyCourseAccessCode(email, code) {
      const cleanEmail = cleanString(email, 254).toLowerCase(), cleanCode = cleanString(code, 12).replace(/\s/g, '');
      if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) return Promise.reject(new Error('Informe o e-mail e o código de 6 dígitos.'));
      return transport.request('mfVerifyCourseAccessCode', { email: cleanEmail, code: cleanCode, frontId: settings.frontId });
    }
    function validateCourseAccess(accessToken) {
      const clean = cleanString(accessToken, 4096);
      if (!clean) return Promise.resolve({ valid: false });
      return transport.request('mfValidateCourseAccess', { accessToken: clean, frontId: settings.frontId });
    }
    function registerAccount(accessToken, profile, saveProgressConsent) {
      const generation = sessionGeneration, clean = whitelistProfile(profile);
      if (saveProgressConsent !== true) return Promise.reject(new Error('Confirme que deseja salvar o andamento para criar a conta.'));
      if (!clean.firstName || !clean.currentRole || !clean.desiredRole || !clean.email) return Promise.reject(new Error('Informe nome, cargos e o e-mail que foi validado.'));
      return transport.request('mfRegisterAccount', { accessToken: cleanString(accessToken, 4096), frontId: settings.frontId, profile: clean, saveProgressConsent: true }).then((result) => rememberAccount(result, generation));
    }
    function resumeAccount(accessToken) {
      const generation = sessionGeneration;
      return transport.request('mfResumeAccount', { accessToken: cleanString(accessToken, 4096), frontId: settings.frontId }).then((result) => rememberAccount(result, generation));
    }
    function load() { const generation = sessionGeneration; return call('mfLoad', { sessionToken }).then((result) => rememberAccount(result, generation)); }
    function saveProfile(profile, preferences) {
      const clean = whitelistProfile(profile);
      if (!clean.firstName || !clean.currentRole || !clean.desiredRole) throw new Error('firstName, currentRole e desiredRole são obrigatórios; email e whatsapp são opcionais.');
      return call('mfSaveStudentProfile', { sessionToken, frontId: settings.frontId, profile: clean, consent: true });
    }
    function setContactMaterialsConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Informe uma escolha explícita para novos materiais.'));
      return call('mfSetContactMaterialsConsent', { sessionToken, consent });
    }
    function getProfile() { return call('mfGetStudentProfile', { sessionToken, frontId: settings.frontId }); }
    function getContactMaterialsConsent() { return call('mfGetContactMaterialsConsent', { sessionToken }); }
    function saveCourseProgress(courseId, progress) {
      const base = coursePayload(courseId);
      return call('mfSaveCourseProgress', Object.assign(base, { progress: whitelistProgress(progress), consent: true }));
    }
    function getCourseProgress(courseId) { return call('mfGetCourseProgress', coursePayload(courseId)); }
    function consentLearning() { return call('mfConsentLearning', { sessionToken, consent: true }); }
    function getLearningState() { return call('mfGetLearningState', { sessionToken, frontId: settings.frontId }); }
    function saveLearningState(state, expectedRevision) {
      return call('mfSaveLearningState', { sessionToken, frontId: settings.frontId, expectedRevision: expectedRevision == null ? 0 : expectedRevision, state, consent: true });
    }
    function issueCourseCertificate(courseId, derivedMarkers) {
      const clean = whitelistProgress(derivedMarkers);
      if (!derivedMarkers || derivedMarkers.complete !== true) return Promise.reject(new Error('Certificado só pode ser emitido após conclusão derivada localmente; não aceite um indicador livre.'));
      const expected = Object.keys(clean.modulos).length > 0 && Object.keys(clean.books).length === Object.keys(clean.modulos).length && clean.avaliacoes['mini-prova'] && clean.avaliacoes['mini-prova'].concluida === true;
      if (!expected) return Promise.reject(new Error('Certificado só pode ser emitido após conclusão real de módulos, Books e mini-prova.'));
      if (settings.frontId === 'gestor' && courseId === 'curso-06' && clean.gestorProfileComplete !== true) return Promise.reject(new Error('Certificado Gestor curso-06 exige o perfil especial concluído.'));
      return saveCourseProgress(courseId, clean).then(() => call('mfIssueCourseCertificate', Object.assign(coursePayload(courseId), { consent: true, idempotencyKey: 'certificate-' + settings.frontId + '-' + cleanString(courseId, 120) })));
    }
    function validateCourseCertificate(serial) { return call('mfValidateCourseCertificate', { serial: cleanString(serial, 120) }); }
    function deleteMultiFrontData(confirmation) {
      requireOptIn();
      if (!sessionToken) return Promise.reject(new Error('Sessão autenticada necessária para apagar os dados multifrente.'));
      if (confirmation !== DELETE_CONFIRMATION) return Promise.reject(new Error('Digite a confirmação exata: APAGAR MULTIFRENTE.'));
      return call('mfDeleteMultiFrontData', { sessionToken, confirmation: DELETE_CONFIRMATION }).then((result) => {
        setOptIn(false);
        return result;
      });
    }
    return { channel: CHANNEL, frontId: settings.frontId, isEnabled: transport.enabled, isOptedIn: () => optIn, setOptIn, setSessionToken, clearSession, getSessionToken: () => sessionToken, getAccountState: () => accountState, requestCourseAccessCode, verifyCourseAccessCode, validateCourseAccess, registerAccount, resumeAccount, load, saveProfile, setContactMaterialsConsent, getContactMaterialsConsent, getProfile, saveCourseProgress, getCourseProgress, consentLearning, getLearningState, saveLearningState, issueCourseCertificate, validateCourseCertificate, deleteMultiFrontData, dispose: transport.dispose, hasIframe: transport.hasFrame, getTargetOrigin: transport.getTargetOrigin };
  }
  return { CHANNEL, FRONTS: Array.from(FRONTS), DEFAULT_BRIDGE_ORIGIN, PROFILE_KEYS, PROGRESS_KEYS, DELETE_CONFIRMATION, whitelistProfile, whitelistProgress, createTransport, createClient };
});
