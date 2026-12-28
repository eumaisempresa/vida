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
  var transport = ready ? window.EUPlusCourseClient.createTransport({
    enabled: true,
    bridgeUrl: bridgeUrl,
    bridgeOrigin: bridgeOrigin,
    timeoutMs: 15000,
    window: window,
    document: document
  }) : null;

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }
  function hasExactKeys(value, expected) {
    var actual = Object.keys(value).sort();
    return actual.length === expected.length && actual.every(function (key, index) {
      return key === expected[index];
    });
  }
  function validIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var parts = value.split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] &&
      date.getUTCMonth() === parts[1] - 1 &&
      date.getUTCDate() === parts[2];
  }
  function parsePublicResponse(raw) {
    if (!isObject(raw) || typeof raw.valid !== 'boolean') return null;
    if (raw.valid === false) return hasExactKeys(raw, ['valid']) ? { valid: false } : null;
    if (!hasExactKeys(raw, ['date', 'firstName', 'valid'])) return null;
    if (typeof raw.firstName !== 'string' || raw.firstName.trim() !== raw.firstName ||
        !/^[\p{L}][\p{L}'’-]{0,79}$/u.test(raw.firstName) || !validIsoDate(raw.date)) return null;
    return { valid: true, firstName: raw.firstName, date: raw.date };
  }
  function clearResult() {
    resultBox.replaceChildren();
    resultBox.hidden = true;
  }
  function showResult(certificate) {
    resultBox.replaceChildren();
    var heading = document.createElement('h2');
    var details = document.createElement('dl');
    heading.textContent = 'Registro ativo encontrado';
    [['Primeiro nome', certificate.firstName], ['Data de conclusão', certificate.date]].forEach(function (pair) {
      var term = document.createElement('dt');
      var value = document.createElement('dd');
      term.textContent = pair[0];
      value.textContent = pair[1];
      details.append(term, value);
    });
    var explanation = document.createElement('p');
    explanation.className = 'notice';
    explanation.textContent = 'A consulta confirmou somente o primeiro nome e a data autorizados para exibição pública. Isso não constitui diploma ou credencial oficial.';
    resultBox.append(heading, details, explanation);
    resultBox.hidden = false;
  }

  if (!ready || !transport || !transport.enabled) {
    button.disabled = true;
    status.textContent = 'A consulta pública está temporariamente indisponível. Nenhum dado identificável será exibido sem autorização pública separada.';
  } else {
    status.textContent = 'Informe o código para consultar o registro público.';
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    clearResult();
    if (!transport || !transport.enabled) {
      status.textContent = 'A consulta pública está temporariamente indisponível.';
      return;
    }
    var serial = String(serialInput.value || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{12,80}$/.test(serial)) {
      status.textContent = 'Confira o código impresso no certificado e tente novamente.';
      serialInput.focus();
      return;
    }
    button.disabled = true;
    status.textContent = 'Consultando o registro…';
    try {
      var certificate = parsePublicResponse(await transport.request('mfValidateCourseCertificate', { serial: serial }));
      if (!certificate || certificate.valid !== true) {
        status.textContent = 'Nenhum registro público autorizado corresponde a esse código.';
        return;
      }
      showResult(certificate);
      status.textContent = 'Consulta concluída.';
    } catch (error) {
      status.textContent = 'Não foi possível concluir a consulta agora. Tente novamente mais tarde.';
    } finally {
      button.disabled = false;
    }
  });
})();
