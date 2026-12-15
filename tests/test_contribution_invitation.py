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

    def test_invitation_appears_after_assessment_and_only_for_prepared_certificate(self):
        self.assertIn('if (courseProgress(course).assessment)', self.app)
        self.assertIn('panel.appendChild(invitation)', self.app)
        self.assertIn("preparedInvitation.classList.remove('hidden')", self.app)
        self.assertIn("preparedInvitation.classList.add('hidden')", self.app)

    def test_contribution_and_sharing_have_equal_visual_weight(self):
        self.assertIn("actionButton('Contribuição voluntária', 'button button-primary'", self.app)
        self.assertIn("actionButton('Compartilhar esta trilha', 'button button-primary'", self.app)
        self.assertIn('.contribution-actions .button{width:100%', self.css)

    def test_asaas_placeholder_has_no_fake_destination_or_payment_gate(self):
        self.assertIn('Link Asaas reservado para quando Bruno o fornecer.', self.app)
        self.assertNotIn('https://asaas.com', self.app)
        self.assertNotIn('pixKey', self.app)
        self.assertNotIn('donationRequired', self.app)

if __name__ == '__main__':
    unittest.main()
