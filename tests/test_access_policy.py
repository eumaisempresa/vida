import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class AccessPolicyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = (ROOT / "app.js").read_text(encoding="utf-8")
        cls.index = (ROOT / "index.html").read_text(encoding="utf-8")
        cls.config = (ROOT / "euplus-mf-config.js").read_text(encoding="utf-8")
        cls.sync = (ROOT / "integrada/euplus-sync-ui.js").read_text(encoding="utf-8")

    def test_content_starts_open_and_direct_routes_are_not_gated(self):
        self.assertIn("let accessMode = 'temporary';", self.app)
        self.assertNotIn("Confirme seu e-mail para acessar", self.app)
        self.assertNotIn("if (accessMode === 'locked')", self.app)
        self.assertIn("if (parts[0] === 'curso'", self.app)
        self.assertIn("if (parts[0] === 'book'", self.app)
        self.assertIn("if (parts[0] === 'prova'", self.app)

    def test_public_catalog_links_all_courses(self):
        links = re.findall(r'href="#curso/(curso-\d{2})"', self.index)
        self.assertEqual(links, [f"curso-{i:02d}" for i in range(1, 11)])
        self.assertNotIn("60 dias", self.index)
        self.assertNotIn("código de uso único", self.index)

    def test_backend_is_disabled_and_copy_is_transparent(self):
        self.assertIn("EUPlusMF_STAGING_ENABLED = false", self.config)
        self.assertIn("Seu progresso ainda não está sendo salvo na sua conta. Se fechar ou recarregar esta página, as respostas podem se perder.", self.index)
        self.assertIn("só afirmaremos salvamento em conta quando a integração estiver ativa e testada", self.sync)
        self.assertIn("opt-in separado", self.index)
        self.assertIn("ails.eumaisempresa.com.br/privacidade/", self.index)

    def test_certificate_consent_is_explicit_unchecked_and_issue_is_blocked(self):
        self.assertIn("Autorizo a emissão e o registro interno do certificado", self.app)
        self.assertIn("Autorizo separadamente a consulta pública", self.app)
        self.assertIn("issueConsent.checked = false", self.app)
        self.assertIn("Marque o consentimento de emissão", self.app)
        self.assertIn("pelo menos ${EUPlusProgress.ASSESSMENT_PASS_PERCENT}%", self.app)
        self.assertIn("Books, quizzes e atividades permanecem abertos e opcionais", self.app)
        self.assertIn("serviço de validação precisa ser ativado", self.app)
        self.assertIn("nenhum certificado, código ou registro permanente será criado localmente", self.app)
        self.assertNotIn("window.print()", self.app[self.app.index("function renderCertificate"):self.app.index("function renderVolume")])


if __name__ == "__main__":
    unittest.main()
