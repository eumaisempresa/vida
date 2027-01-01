(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusCourseClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CHANNEL = 'euplus-course-v1';
  const FRONTS = new Set(['empreender', 'negocio', 'gestor', 'vida', 'missao', 'executivo']);
  // Exact HTTPS origins accepted by the Apps Script bridge.
  const DEFAULT_BRIDGE_ORIGIN = 'https://script.google.com';
  const AUTH_ACTIONS = new Set(['mfRequestRegistrationCode', 'mfRegisterAccount', 'mfRequestEmailCode', 'mfConfirmEmailCode']);
  const PROFILE_KEYS = ['firstName', 'currentRole', 'desiredRole', 'email', 'whatsapp'];
  const PROGRESS_KEYS = ['modules', 'books', 'miniProva'];
  const DELETE_CONFIRMATION = 'APAGAR MULTIFRENTE';
  const ACTIONS = new Set([
    'mfRequestRegistrationCode', 'mfRegisterAccount', 'mfRequestEmailCode', 'mfConfirmEmailCode', 'mfLoad',
    'mfSaveStudentProfile', 'mfGetStudentProfile', 'mfGetContactMaterialsConsent', 'mfSetContactMaterialsConsent', 'mfSetConsentPreferences', 'mfSaveCourseProgress',
    'mfGetCourseProgress', 'mfGetLearningState', 'mfSaveLearningState', 'mfSetCertificateConsent', 'mfSetCertificateDisplayConsent',
    'mfGetFinalAssessment', 'mfGetFinalAvailabilityReadOnly', 'mfGetCourseCertificationStatus', 'mfStartFinalAssessment', 'mfSubmitFinalAssessment', 'mfIssueCourseCertificate', 'mfIssueGuestCourseCertificate', 'mfValidateCourseCertificate', 'mfRevokeCertificateDisplayByToken', 'mfDeleteMultiFrontData'
  ]);
  const API_ROUTE_BY_METHOD = Object.freeze({
    requestRegistrationCode: 'mfRequestRegistrationCode',
    requestEmailCode: 'mfRequestEmailCode', confirmEmailCode: 'mfConfirmEmailCode',
    issueCourseCertificate: 'mfIssueCourseCertificate', issueGuestCourseCertificate: 'mfIssueGuestCourseCertificate'
  });
  const SYNC_ACTIONS = new Set(['mfGetLearningState', 'mfSaveLearningState', 'mfGetCourseProgress', 'mfSaveCourseProgress']);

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
        if (!/^\d+$/.test(id)) return;
        const raw = value[id], entry = object(raw);
        if (raw !== true && entry[key] !== true) return;
        const item = { [key]: true };
        // Books may carry their evidence text; scores and assessment data stay local.
        if (key === 'concluido' && value === source.books) {
          const text = typeof entry.text === 'string' ? entry.text : entry.response;
          if (typeof text === 'string') item.text = cleanString(text, 5000);
        }
        result[String(Number(id))] = item;
      });
      return result;
    }
    const result = { modulos: flags(source.modulos || source.modules, 'concluido'), books: flags(source.books, 'concluido') };
    Object.keys(result.books).forEach((id) => {
      const item = result.books[id];
      if (!item.text && item.response) item.text = item.response;
      if (!item.text || item.text.length < 80) throw new Error('Cada Book concluído precisa de resposta com pelo menos 80 caracteres.');
    });
    if (source.booksText !== undefined) {
      if (typeof source.booksText !== 'string' || cleanString(source.booksText, 5000).length < 80) throw new Error('Texto de Books insuficiente.');
      result.booksText = cleanString(source.booksText, 5000);
    }
    if (source.evidences !== undefined) {
      if (typeof source.evidences !== 'string' || cleanString(source.evidences, 5000).length < 80) throw new Error('Evidências insuficientes.');
      result.evidences = cleanString(source.evidences, 5000);
    }
    if (source.gestorProfileComplete === true) result.gestorProfileComplete = true;
    return result;
  }
  function certificateEvidenceComplete(progress) {
    const modules = Object.keys(progress.modulos || {}), books = Object.keys(progress.books || {}), exam = progress.avaliacoes && progress.avaliacoes['mini-prova'];
    return modules.length > 0 && books.length === modules.length
      && books.every((id) => progress.books[id] && typeof progress.books[id].text === 'string' && progress.books[id].text.length >= 80)
      && typeof progress.booksText === 'string' && progress.booksText.length >= 80
      && typeof progress.evidences === 'string' && progress.evidences.length >= 80
      && exam && exam.concluida === true && typeof exam.answer === 'string' && exam.answer.length >= 150
      && typeof exam.justification === 'string' && exam.justification.length >= 80
      && Number.isFinite(exam.score) && exam.score >= 70;
  }
  function validCourse(courseId) { return cleanString(courseId, 120).length > 0; }
  function payloadBase(sessionToken, frontId, courseId) {
    return { sessionToken: cleanString(sessionToken, 240), frontId: cleanString(frontId, 40), courseId: cleanString(courseId, 120) };
  }
  function finalAssessmentPayload(data) {
    const source = object(data);
    const result = {};
    if (typeof source.text === 'string') result.text = cleanString(source.text, 12000);
    if (typeof source.justification === 'string') result.justification = cleanString(source.justification, 6000);
    if (Array.isArray(source.rubricScores)) {
      if (source.rubricScores.length !== 3 || source.rubricScores.some((score) => typeof score !== 'boolean' && (!Number.isSafeInteger(score) || score < 0 || score > 10))) throw new Error('rubricScores deve conter três marcações válidas.');
      result.rubricScores = source.rubricScores.slice();
    } else if (Array.isArray(source.answerOptionIndexes)) {
      if (source.answerOptionIndexes.length !== 10 || source.answerOptionIndexes.some((answer) => !Number.isSafeInteger(answer) || answer < 0 || answer > 3)) throw new Error('answerOptionIndexes deve conter dez alternativas válidas.');
      result.answerOptionIndexes = source.answerOptionIndexes.slice();
    } else throw new Error('Informe rubricScores ou answerOptionIndexes conforme a prova oficial.');
    return result;
  }
  function exactSavedConsent(result, field, expected) {
    if (!result || result.saved !== true || result[field] !== expected) throw new Error('Consentimento não confirmado pelo servidor.');
    return result;
  }
  function validRevocationCredential(value) { return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value.trim()); }
  function registerAccountPayload(email, code, profile, saveProgressConsent, newsConsent) {
    const cleanEmail = cleanString(email, 254).toLowerCase();
    const cleanCode = cleanString(code, 12).replace(/\s/g, '');
    if (!/^\d{6}$/.test(cleanCode)) throw new Error('Informe o código de 6 dígitos.');
    if (saveProgressConsent !== true && saveProgressConsent !== false) throw new Error('Escolha explicitamente se deseja salvar o andamento.');
    if (newsConsent !== true && newsConsent !== false) throw new Error('Escolha explicitamente se deseja receber novidades.');
    return { email: cleanEmail, code: cleanCode, profile: whitelistProfile(profile), saveProgressConsent, newsConsent };
  }
  function saveLearningStatePayload(sessionToken, frontId, state, expectedRevision) {
    const payload = { sessionToken: cleanString(sessionToken, 240), frontId: cleanString(frontId, 40), state, expectedRevision: expectedRevision == null ? 0 : expectedRevision };
    if (JSON.stringify(payload.state == null ? {} : payload.state).length > 18000) throw new Error('O andamento excede o limite de 18.000 caracteres.');
    return payload;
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
      var bridgeUrl = settings.bridgeUrl;
      try {
        var pageAddress = new URL(hostWindow.location.href);
        var bridgeAddress = new URL(bridgeUrl, pageAddress.href);
        if (bridgeUrl && pageAddress.protocol === 'https:' && bridgeAddress.protocol === 'https:') {
          bridgeAddress.searchParams.set('parentOrigin', pageAddress.origin);
          bridgeUrl = bridgeAddress.toString();
        }
      } catch (_) {}
      frame.src = bridgeUrl;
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
    const settings = Object.assign({ enabled: false, bridgeUrl: '', frontId: '', sessionToken: '', consent: false, certificateEnabled: false }, options || {});
    if (!validFront(settings.frontId)) throw new Error('frontId deve ser uma das cinco frentes EU+: empreender, negocio, gestor, vida ou missao.');
    const transport = createTransport(settings);
    const finalAvailabilityRequests = new Map();
    let optIn = settings.consent === true;
    let sessionToken = cleanString(settings.sessionToken, 240);
    let accountState = null;
    let sessionGeneration = 0;
    function requireOptIn() { if (!optIn) throw new Error('Opt-in explícito necessário antes de sincronizar.'); }
    function call(action, payload) { if (SYNC_ACTIONS.has(action)) requireOptIn(); return transport.request(action, payload); }
    function coursePayload(courseId) {
      if (!validCourse(courseId)) throw new Error('courseId obrigatório.');
      return payloadBase(sessionToken, settings.frontId, courseId);
    }
    function setOptIn(value) {
      optIn = value === true && Boolean(accountState && accountState.saveProgressConsent === true);
      return optIn;
    }
    function setSessionToken(token, state) {
      sessionGeneration += 1;
      transport.cancelPending(new Error('Identidade alterada.'));
      sessionToken = cleanString(token, 240);
      accountState = state && typeof state === 'object' ? state : null;
      optIn = Boolean(accountState && accountState.saveProgressConsent === true);
      return sessionToken;
    }
    function clearSession() {
      sessionGeneration += 1;
      transport.cancelPending(new Error('Sessão encerrada.'));
      sessionToken = '';
      accountState = null;
      optIn = false;
    }
    function rememberAccount(result, generation) {
      if (generation !== sessionGeneration) return result;
      sessionToken = cleanString(result && result.sessionToken, 240) || sessionToken;
      if (result && result.state && typeof result.state === 'object') {
        accountState = result.state;
        optIn = accountState.saveProgressConsent === true;
      }
      return result;
    }
    function requestRegistrationCode(email) {
      const clean = cleanString(email, 254).toLowerCase();
      if (!clean) return Promise.reject(new Error('Informe seu e-mail.'));
      return transport.request('mfRequestRegistrationCode', { email: clean });
    }
    function registerAccount(email, code, profile, saveProgressConsent, newsConsent) {
      const generation = sessionGeneration;
      let payload;
      try { payload = registerAccountPayload(email, code, profile, saveProgressConsent, newsConsent); } catch (error) { return Promise.reject(error); }
      if (!payload.profile.firstName || !payload.profile.currentRole || !payload.profile.desiredRole || payload.profile.email !== payload.email) return Promise.reject(new Error('Informe nome, cargos e o e-mail que foi validado.'));
      return transport.request('mfRegisterAccount', payload).then((result) => rememberAccount(result, generation));
    }
    function requestEmailCode(email) { const clean = cleanString(email, 254).toLowerCase(); if (!clean) return Promise.reject(new Error('Informe seu e-mail.')); return transport.request(API_ROUTE_BY_METHOD.requestEmailCode, { email: clean }); }
    function confirmEmailCode(email, code) { const clean = cleanString(email, 254).toLowerCase(), c = cleanString(code, 12).replace(/\s/g, ''); if (!clean || !/^\d{6}$/.test(c)) return Promise.reject(new Error('Informe o e-mail e o código de 6 dígitos.')); const generation = sessionGeneration; return transport.request(API_ROUTE_BY_METHOD.confirmEmailCode, { email: clean, code: c }).then((result) => rememberAccount(result, generation)); }
    function load() { const generation = sessionGeneration; return call('mfLoad', { sessionToken }).then((result) => rememberAccount(result, generation)); }
    function saveProfile() {
      return Promise.reject(new Error('Escolha explicitamente o perfil pelo cadastro V22; atualização legada indisponível.'));
    }
    function setContactMaterialsConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Informe uma escolha explícita para novos materiais.'));
      const saveProgressConsent = object(accountState).saveProgressConsent;
      if (saveProgressConsent !== true && saveProgressConsent !== false) return Promise.reject(new Error('A preferência de salvamento ainda não foi confirmada.'));
      return setConsentPreferences(saveProgressConsent, consent);
    }
    function setConsentPreferences(saveProgressConsent, newsConsent) {
      if (saveProgressConsent !== true && saveProgressConsent !== false) return Promise.reject(new Error('Informe uma escolha explícita para salvar o andamento.'));
      if (newsConsent !== true && newsConsent !== false) return Promise.reject(new Error('Informe uma escolha explícita para novidades.'));
      const generation = sessionGeneration;
      return transport.request('mfSetConsentPreferences', { sessionToken, saveProgressConsent, newsConsent }).then((result) => {
        if (generation !== sessionGeneration) { const error = new Error('A sessão mudou durante o salvamento; a resposta obsoleta foi ignorada.'); error.code = 'STALE_SESSION'; error.stale = true; throw error; }
        if (!result || result.saved !== true || result.saveProgressConsent !== saveProgressConsent || result.newsConsent !== newsConsent) throw new Error('Preferências não confirmadas pelo servidor.');
        accountState = Object.assign({}, accountState || {}, { saveProgressConsent, newsConsent });
        optIn = saveProgressConsent;
        return result;
      });
    }
    function getProfile() { return call('mfGetStudentProfile', { sessionToken, frontId: settings.frontId }); }
    function getContactMaterialsConsent() { return load().then((result) => ({ consented: object(result && result.state).newsConsent === true, saveProgressConsent: object(result && result.state).saveProgressConsent === true })); }
    function saveCourseProgress(courseId, progress) {
      const base = coursePayload(courseId);
      return call('mfSaveCourseProgress', Object.assign(base, { progress: whitelistProgress(progress) }));
    }
    function getCourseProgress(courseId) { return call('mfGetCourseProgress', coursePayload(courseId)); }
    function assessmentCall(action, courseId, extra) {
      if (!sessionToken) return Promise.reject(new Error('Sessão autenticada necessária para a prova oficial.'));
      return transport.request(action, Object.assign(coursePayload(courseId), extra || {}));
    }
    function certificateCall(action, consent) {
      if (!sessionToken) return Promise.reject(new Error('Sessão cadastrada necessária para consentimento de certificado.'));
      return transport.request(action, { sessionToken, consent });
    }
    function setCertificateConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Consentimento de certificado deve ser explícito.'));
      return certificateCall('mfSetCertificateConsent', consent).then((result) => {
        exactSavedConsent(result, 'certificateConsent', consent);
        if (accountState && result) accountState = Object.assign({}, accountState, { certificateConsent: consent, certificateIssueConsent: consent });
        return result;
      });
    }
    function setCertificateDisplayConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Consentimento de exibição deve ser explícito.'));
      return certificateCall('mfSetCertificateDisplayConsent', consent).then((result) => {
        exactSavedConsent(result, 'certificateDisplayConsent', consent);
        if (!Array.isArray(result.revocationTokens)) throw new Error('Resposta de exibição sem tokens de revogação.');
        if (accountState && result) accountState = Object.assign({}, accountState, { certificateDisplayConsent: consent });
        return result;
      });
    }
    function getCourseCertificationStatus(courseId) { return call('mfGetCourseCertificationStatus', coursePayload(courseId)); }
    function getFinalAvailabilityReadOnly(courseId) {
      const cleanCourseId = cleanString(courseId, 120);
      if (!validCourse(cleanCourseId)) return Promise.reject(new Error('courseId obrigatório.'));
      if (finalAvailabilityRequests.has(cleanCourseId)) return finalAvailabilityRequests.get(cleanCourseId);
      const request = transport.request('mfGetFinalAvailabilityReadOnly', { frontId: cleanString(settings.frontId, 40).toLowerCase(), courseId: cleanCourseId })
        .finally(() => { finalAvailabilityRequests.delete(cleanCourseId); });
      finalAvailabilityRequests.set(cleanCourseId, request);
      return request;
    }
    function getFinalAssessment(courseId) { return assessmentCall('mfGetFinalAssessment', courseId); }
    function startFinalAssessment(courseId) { return assessmentCall('mfStartFinalAssessment', courseId); }
    function submitFinalAssessment(attemptToken, data, courseId) {
      const token = cleanString(attemptToken, 240);
      if (!token) return Promise.reject(new Error('attemptToken obrigatório.'));
      let payload;
      try { payload = finalAssessmentPayload(data); } catch (error) { return Promise.reject(error); }
      return assessmentCall('mfSubmitFinalAssessment', courseId, Object.assign(payload, { attemptToken: token }));
    }
    function consentLearning() {
      return Promise.reject(new Error('escolha explícita de aprendizado legada indisponível no contrato V22.'));
    }
    function getLearningState() { return call('mfGetLearningState', { sessionToken, frontId: settings.frontId }); }
    function saveLearningState(state, expectedRevision) {
      return call('mfSaveLearningState', saveLearningStatePayload(sessionToken, settings.frontId, state, expectedRevision));
    }
    function issueCourseCertificate(courseId, printedName, certificateConsent, progress) {
      if (settings.certificateEnabled !== true) return Promise.reject(new Error('Emissão de certificados indisponível até a ativação confirmada do backend.'));
      if (!sessionToken) return Promise.reject(new Error('Sessão cadastrada necessária para emitir o certificado.'));
      if (!validCourse(courseId)) return Promise.reject(new Error('courseId obrigatório.'));
      const fullName = cleanString(printedName, 120);
      if (certificateConsent !== true) return Promise.reject(new Error('Consentimento explícito do certificado necessário.'));
      if (fullName.split(/\s+/).filter(Boolean).length < 2) return Promise.reject(new Error('Informe o nome completo para o certificado.'));
      // O backend verifica a avaliação final; não transmitir progresso, Books, quizzes ou nota local.
      return call(API_ROUTE_BY_METHOD.issueCourseCertificate, Object.assign(coursePayload(courseId), { printedName: fullName }));
    }
    function issueGuestCourseCertificate(courseId, printedName, accessToken, progress, certificateConsent) {
      return Promise.reject(new Error('Cadastro e sessão autenticada necessários para emitir o certificado.'));
    }
    function validateCourseCertificate(serial) { return call('mfValidateCourseCertificate', { serial: cleanString(serial, 120) }); }
    function revokeCertificateDisplayByToken(token) {
      const credential = cleanString(token, 64).toLowerCase();
      if (!validRevocationCredential(credential)) return Promise.reject(new Error('Credencial privada inválida.'));
      return transport.request('mfRevokeCertificateDisplayByToken', { revocationToken: credential });
    }
    function deleteMultiFrontData(confirmation) {
      if (!sessionToken) return Promise.reject(new Error('Sessão autenticada necessária para apagar os dados multifrente.'));
      if (confirmation !== DELETE_CONFIRMATION) return Promise.reject(new Error('Digite a confirmação exata: APAGAR MULTIFRENTE.'));
      return call('mfDeleteMultiFrontData', { sessionToken, confirmation: DELETE_CONFIRMATION }).then((result) => {
        clearSession();
        return result;
      });
    }
    return { channel: CHANNEL, frontId: settings.frontId, isEnabled: transport.enabled, isCertificateEnabled: () => settings.certificateEnabled === true, isOptedIn: () => optIn, setOptIn, setSessionToken, clearSession, getSessionToken: () => sessionToken, getAccountState: () => accountState, requestRegistrationCode, registerAccount, requestEmailCode, confirmEmailCode, load, saveProfile, setConsentPreferences, setContactMaterialsConsent, getContactMaterialsConsent, getProfile, saveCourseProgress, getCourseProgress, setCertificateConsent, setCertificateDisplayConsent, getCourseCertificationStatus, getFinalAvailabilityReadOnly, getFinalAssessment, startFinalAssessment, submitFinalAssessment, consentLearning, getLearningState, saveLearningState, issueCourseCertificate, issueGuestCourseCertificate, validateCourseCertificate, revokeCertificateDisplayByToken, dispose: transport.dispose, hasIframe: transport.hasFrame, getTargetOrigin: transport.getTargetOrigin };
  }
  return { CHANNEL, FRONTS: Array.from(FRONTS), DEFAULT_BRIDGE_ORIGIN, PROFILE_KEYS, PROGRESS_KEYS, DELETE_CONFIRMATION, API_ROUTE_BY_METHOD, SUPPORTED_ACTIONS: Array.from(ACTIONS), whitelistProfile, whitelistProgress, finalAssessmentPayload, registerAccountPayload, saveLearningStatePayload, createTransport, createClient };
});
