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

    def test_invitation_is_shown_after_a_passed_mini_exam(self):
        self.assertIn('if (courseProgress(course).assessment)', self.app)
        self.assertIn('panel.appendChild(invitation)', self.app)

    def test_prepared_certificate_includes_printable_learning_record_and_actions(self):
        self.assertIn('learning-record', self.app)
        self.assertIn('learning.appendChild(preparedInvitation)', self.app)
        self.assertIn("preparedInvitation.classList.remove('no-print')", self.app)
        self.assertIn('.learning-record .contribution-actions .button{display:inline-flex!important}', self.css)
        self.assertIn('break-before:page', self.css)

    def test_contribution_and_sharing_have_equal_visual_weight(self):
        self.assertIn("link('Contribuição voluntária', 'https://www.asaas.com/000/c/sn1pse2obv3fpi7w'", self.app)
        self.assertIn("actionButton('Compartilhar esta trilha', 'button button-primary'", self.app)
        self.assertIn('.contribution-actions .button{width:100%', self.css)

    def test_contribution_uses_approved_optional_destination_and_never_gates_completion(self):
        self.assertNotIn('donationRequired', self.app)
        self.assertNotIn('pixKey', self.app)
        self.assertIn('https://www.asaas.com/000/c/sn1pse2obv3fpi7w', self.app)
        self.assertIn('Contribuir é opcional e não condiciona acesso, andamento ou certificado.', self.app)


if __name__ == '__main__':
    unittest.main()
