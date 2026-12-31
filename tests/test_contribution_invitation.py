import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
OFFICIAL = (
    'Você recebeu aqui conteúdo de qualidade, do tipo que normalmente custaria alto. '
    'Nós disponibilizamos para você crescer, com o EU+ ao seu lado, sem colocar preço no valor do seu desenvolvimento. '
    'Se a gratidão pelo que aprendeu te move, faça uma contribuição voluntária pelo link. '
    'E compartilhe e divulgue nossas trilhas de formação, para que outras pessoas também recebam.'
)


class ContributionInvitationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = (ROOT / 'app.js').read_text(encoding='utf-8')
        cls.css = (ROOT / 'styles.css').read_text(encoding='utf-8')

    def test_official_copy_is_exact_and_appears_once_in_source(self):
        self.assertEqual(1, self.app.count(OFFICIAL))

    def test_invitation_is_shown_only_after_official_approval(self):
        self.assertIn('function officialAssessmentPassed(result)', self.app)
        self.assertIn('getCourseCertificationStatus(course.course_id)', self.app)
        self.assertIn('if (officialAssessmentPassed(result)', self.app)
        self.assertNotIn('if (courseProgress(course).assessment)', self.app)

    def test_certificate_requires_consent_and_stays_blocked_without_validation_backend(self):
        self.assertIn('Aceito expressamente os Termos do certificado e autorizo a emissão', self.app)
        self.assertIn('não autoriza exibição pública', self.app)
        self.assertIn('Autorizo separadamente a exibição pública opcional', self.app)
        self.assertIn('issueConsent.checked = false', self.app)
        self.assertIn('prova oficial, persistência independente dos consentimentos nem status de certificação', self.app)
        self.assertIn('nenhum certificado, código, registro permanente ou dado público será criado', self.app)

    def test_contribution_and_sharing_have_equal_visual_weight(self):
        self.assertIn("link('Contribuição voluntária', 'https://www.asaas.com/000/c/sn1pse2obv3fpi7w'", self.app)
        self.assertIn("actionButton('Compartilhar esta trilha', 'button button-primary'", self.app)
        self.assertIn('.contribution-actions .button{width:100%', self.css)

    def test_contribution_uses_authorized_optional_destination_and_never_gates_completion(self):
        self.assertNotIn('donationRequired', self.app)
        self.assertNotIn('pixKey', self.app)
        self.assertIn('https://www.asaas.com/000/c/sn1pse2obv3fpi7w', self.app)
        self.assertIn('A contribuição é opcional e não condiciona acesso, andamento ou certificado.', self.app)


if __name__ == '__main__':
    unittest.main()
