(function () {
  'use strict';
  var form = document.getElementById('validation-form');
  var serialInput = document.getElementById('serial');
  var button = document.getElementById('validate-button');
  var status = document.getElementById('validation-status');
  var resultBox = document.getElementById('validation-result');
  var config = window.EUPlusMF_CONFIG || {};
  var bridgeUrl = String(window.EUPlusMF_BRIDGE_URL || config.bridgeUrl || '');
  var bridgeOrigin = String(window.EUPlusMF_BRIDGE_ORIGIN || config.bridgeOrigin || '');
  var ready = Boolean(window.EUPlusCourseClient && bridgeUrl && bridgeOrigin);
  var transport = ready ? window.EUPlusCourseClient.createTransport({ enabled: true, bridgeUrl: bridgeUrl, bridgeOrigin: bridgeOrigin, timeoutMs: 12000, window: window, document: document }) : null;
  var querySerial = new URLSearchParams(window.location.search).get('serial');
  if (querySerial) serialInput.value = querySerial.trim();
  function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
  function unwrap(response) {
    var direct = object(response);
    if (!direct) return null;
    if (Object.prototype.hasOwnProperty.call(direct, 'valid')) return direct;
    var wrapped = object(direct.result) || object(direct.data);
    return wrapped && Object.prototype.hasOwnProperty.call(wrapped, 'valid') ? wrapped : null;
  }
  function safeFirstName(value) {
    if (typeof value !== 'string' || value.trim() !== value || !value || value.length > 80) return '';
    if (!/^[\p{L}]+(?:['’-][\p{L}]+)*$/u.test(value)) return '';
    return value;
  }
  function realIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    var parts = value.split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2] ? value : '';
  }
  function canonical(response) {
    var source = unwrap(response);
    if (!source || source.valid !== true) return null;
    var firstName = safeFirstName(source.firstName);
    var date = realIsoDate(source.date);
    return firstName && date ? { firstName: firstName, date: date } : null;
  }
  function showResult(certificate) {
    resultBox.replaceChildren();
    var heading = document.createElement('h2');
    var details = document.createElement('dl');
    var pairs = [['Primeiro nome', certificate.firstName], ['Data', certificate.date]];
    heading.textContent = 'Registro ativo encontrado';
    pairs.forEach(function (pair) { var term = document.createElement('dt'); var value = document.createElement('dd'); term.textContent = pair[0]; value.textContent = pair[1]; details.append(term, value); });
    var explanation = document.createElement('p');
    explanation.className = 'notice';
    explanation.textContent = 'O código corresponde a um registro interno de conclusão mantido pelas Trilhas EU+. Esta confirmação não equivale a diploma oficial ou credencial oficial.';
    resultBox.append(heading, details, explanation);
    resultBox.hidden = false;
  }
  function failClosed() { resultBox.replaceChildren(); resultBox.hidden = true; status.textContent = 'Nenhum registro público aprovado corresponde a esse código.'; }
  if (!ready) { button.disabled = true; status.textContent = 'A consulta pública permanece publicada, mas está sem conexão à ponte multifrente. Nenhuma consulta foi enviada.'; }
  else status.textContent = 'Informe o código e consulte o registro público.';
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!transport || !transport.enabled) { status.textContent = 'A ponte segura ainda não está configurada; a consulta não foi enviada.'; return; }
    var serial = serialInput.value.trim().toUpperCase();
    if (!/^[A-Z0-9-]{12,80}$/.test(serial)) { failClosed(); status.textContent = 'O formato do código deve ter entre 12 e 80 caracteres alfanuméricos, hífens incluídos.'; return; }
    button.disabled = true; resultBox.hidden = true; status.textContent = 'Consultando o registro…';
    try {
      var certificate = canonical(await transport.request('mfValidateCourseCertificate', { serial: serial }));
      if (!certificate) { failClosed(); return; }
      showResult(certificate); status.textContent = 'Consulta concluída.';
    } catch (error) { failClosed(); status.textContent = 'Não foi possível consultar agora. Tente novamente mais tarde.'; }
    finally { button.disabled = false; }
  });
})();
