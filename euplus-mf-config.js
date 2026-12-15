/* EU+ MultiFront: valores de staging para cada site e para a página de validação.
 * SITE_ORIGIN também deve ser configurado no Apps Script como propriedade do projeto.
 * BRIDGE_ORIGIN permanece vazio até a origem final do iframe do Apps Script ser verificada.
 */
(function (root) {
  'use strict';
  root.EUPlusMF_SITE_ORIGIN = 'https://trilhas.eumaisempresa.com.br';
  root.EUPlusMF_BRIDGE_URL = 'https://script.google.com/macros/s/AKfycbzzNwsgyq0r1Yj8MDMk2NbCSnJyWNv_4_4oHzeJBrhA6XFpkqvL3bIALIfSdWobk0u6/exec?bridge=mf';
  root.EUPlusMF_BRIDGE_ORIGIN = '';
  root.EUPlusMF_STAGING_ENABLED = false;
})(window);
