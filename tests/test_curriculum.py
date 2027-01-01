import json
import re
import unittest
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OFFICIAL_DOMAINS = ("gov.br", "planalto.gov.br", "who.int", "unesco.org", "unicef.org", "un.org")


class VidaCurriculumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((DATA / "cursos.json").read_text(encoding="utf-8"))
        cls.by_id = {course["course_id"]: course for course in cls.manifest}
        cls.sources = [json.loads(path.read_text(encoding="utf-8")) for path in sorted((DATA / "cursos-completos").glob("*.json"))]

    def module(self, course_id, number):
        course = self.by_id[course_id]
        path = DATA / course["module_files"][number - 1]
        return json.loads(path.read_text(encoding="utf-8"))

    def test_ten_courses_seven_modules_and_realistic_workload(self):
        self.assertEqual(len(self.manifest), 10)
        self.assertEqual([course["course_id"] for course in self.manifest], [f"curso-{i:02d}" for i in range(1, 11)])
        self.assertEqual(len(self.sources), 10)
        for course in self.manifest:
            with self.subTest(course=course["course_id"]):
                self.assertEqual(len(course["module_files"]), 7)
                self.assertEqual(course["estimated_workload_hours"], 9)
                self.assertGreaterEqual(len(course["summary"]), 80)
                self.assertEqual(len(course["final_assessment"]["rubric"]), 3)

    def test_public_workload_range_matches_documented_sessions(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("68h20–90h", index)
        self.assertEqual(index.count('<span class="public-course-hours">6h50–9h</span>'), 10)
        self.assertIn("sete sessões de aproximadamente 50–60 minutos", readme)
        self.assertIn("A soma para os dez cursos é 68h20–90h", readme)

    def test_public_catalog_card_links_do_not_use_browser_default_underline(self):
        styles = (ROOT / "styles.css").read_text(encoding="utf-8")
        self.assertRegex(styles, r"\.public-course-link\s*\{[^}]*text-decoration:\s*none\s*;")

    def test_lessons_are_substantive_and_books_require_written_evidence(self):
        for course in self.manifest:
            for number in range(1, 8):
                module = self.module(course["course_id"], number)
                with self.subTest(course=course["course_id"], module=number):
                    words = re.findall(r"\b[\wÀ-ÿ’'-]+\b", module["lesson"])
                    self.assertGreaterEqual(len(words), 220)
                    self.assertGreaterEqual(len([p for p in re.split(r"\n\s*\n", module["lesson"]) if p.strip()]), 3)
                    self.assertGreaterEqual(len(module["book_prompt"].strip()), 80)
                    self.assertRegex(module["activity"].lower(), r"\b(?:minuto|minutos)\b")

    def test_module_files_and_quizzes_are_distinct_and_balanced(self):
        counts = [0, 0, 0, 0]
        for course_index, course in enumerate(self.manifest):
            for number, relative_path in enumerate(course["module_files"], start=1):
                with self.subTest(course=course["course_id"], module=number):
                    self.assertEqual(relative_path, f"cursos/{course['course_id']}/modulo-{number:02d}.json")
                    module = self.module(course["course_id"], number)
                    self.assertEqual(module["number"], number)
                    self.assertTrue(module["title"].strip())
                    quiz = module["quiz"]
                    self.assertTrue(quiz["question"].strip())
                    self.assertEqual(len(quiz["options"]), 4)
                    self.assertEqual(len(set(quiz["options"])), 4)
                    self.assertIn(quiz["answer_index"], range(4))
                    expected = 2 if course["course_id"] == "curso-09" and number == 4 else (course_index + number - 1) % 4
                    self.assertEqual(quiz["answer_index"], expected)
                    counts[quiz["answer_index"]] += 1
                    self.assertGreaterEqual(len(quiz["explanation"].strip()), 80)
                    self.assertNotRegex(quiz["explanation"].lower(), r"\b(?:primeira|segunda|terceira|quarta)\s+(?:opção|alternativa|resposta)\b")
                    lengths = [len(option.strip()) for option in quiz["options"]]
                    correct = lengths[quiz["answer_index"]]
                    longest_distractor = max(length for i, length in enumerate(lengths) if i != quiz["answer_index"])
                    self.assertLessEqual(correct, longest_distractor * 1.2)
        self.assertEqual(counts, [17, 18, 19, 16])

    def test_care_quiz_key_matches_correct_option_without_reordering_saved_answers(self):
        expected_options = [
            "Usá-los para confirmar sozinho uma condição e escolher tratamento pela internet.",
            "Usá-los para esperar indefinidamente, desde que ainda seja possível cumprir algumas tarefas.",
            "Usá-los para orientar o canal de cuidado diante de persistência, piora, prejuízo ou risco.",
            "Usá-los para comparar sua intensidade de sofrimento com a de outras pessoas antes de pedir ajuda.",
        ]
        source = next(course for course in self.sources if course["course_id"] == "curso-09")
        for quiz in (source["modules"][3]["quiz"], self.module("curso-09", 4)["quiz"]):
            self.assertEqual(quiz["options"], expected_options)
            self.assertEqual(quiz["answer_index"], 2)
            self.assertEqual(quiz["options"][quiz["answer_index"]], expected_options[2])

    def test_official_references_are_clickable_and_secure(self):
        found = 0
        for course in self.sources:
            for module in course["modules"]:
                for reference in module.get("references", []):
                    found += 1
                    parsed = urlparse(reference["url"])
                    self.assertEqual(parsed.scheme, "https")
                    host = parsed.hostname or ""
                    self.assertTrue(any(host == domain or host.endswith("." + domain) for domain in OFFICIAL_DOMAINS), reference["url"])
                    self.assertTrue(reference["label"].strip())
                    self.assertTrue(reference["description"].strip())
        self.assertGreaterEqual(found, 10)
        self.assertGreater(sum(len(course.get("modules", [])) for course in self.sources if any(m.get("references") for m in course.get("modules", []))), 10)

    def test_each_course_has_an_integrated_written_mini_exam(self):
        for course in self.manifest:
            with self.subTest(course=course["course_id"]):
                assessment = course["final_assessment"]
                for field in ("title", "challenge", "deliverable"):
                    self.assertTrue(assessment[field].strip())
                self.assertEqual(len(assessment["rubric"]), 3)
                self.assertTrue(all(item.strip() for item in assessment["rubric"]))
                self.assertTrue(any(term in (assessment["deliverable"] + assessment["challenge"]).lower() for term in ("evidência", "registro", "plano", "artefato", "decisão")))

    def test_app_keeps_progress_local_and_requires_confirmed_certificate_status(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        progress = (ROOT / "progress.js").read_text(encoding="utf-8")
        self.assertIn("Continuar de onde parei", app)
        self.assertIn("module.quiz.options", app)
        self.assertIn("shuffleOptionOrder", app)
        self.assertIn("EUPlusProgress.courseProgress", app)
        self.assertIn("Aceito expressamente os Termos do certificado e autorizo a emissão", app)
        self.assertIn("não autoriza exibição pública", app)
        self.assertIn("Autorizo separadamente a exibição pública opcional", app)
        self.assertIn("issueConsent.checked = false", app)
        self.assertIn("a emissão depende do status oficial aprovado e de consentimento explícito", app)
        self.assertIn("BOOK_MIN_CHARS = 80", progress)
        self.assertIn("ASSESSMENT_MIN_CHARS = 150", progress)
        self.assertIn("ASSESSMENT_JUSTIFICATION_MIN_CHARS = 80", progress)
        self.assertIn("ASSESSMENT_PASS_PERCENT = 70", progress)
        self.assertIn("if (saved.passed) return;", app)
        self.assertIn("conteúdo abre diretamente", index.lower())
        self.assertIn("seu progresso ainda não está sendo salvo na sua conta. se fechar ou recarregar esta página, as respostas podem se perder.", index.lower())

    def test_footer_links_ecosystem_and_all_published_tracks(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        expected = [
            "https://www.eumaisempresa.com.br",
            "https://trilhas.eumaisempresa.com.br/empreender/",
            "https://trilhas.eumaisempresa.com.br/negocio/",
            "https://trilhas.eumaisempresa.com.br/gestor/",
            "https://trilhas.eumaisempresa.com.br/vida/",
            "https://trilhas.eumaisempresa.com.br/missao/",
        ]
        for link in expected:
            with self.subTest(link=link):
                self.assertIn(link, index)
        self.assertIn("Responsável pela formação: Bruno Vieira", index)
        self.assertIn("CRA-ES 28692", index)
        self.assertIn("registro em 22/09/2020", index)
        self.assertNotIn("EU+ Empresa ·", index)
        self.assertNotIn("número a preencher", index)
        self.assertIn("EU+ VIDA", index)
        for marker in ("TODO", "INTERNAL NOTE", "desenvolvimento interno"):
            self.assertNotIn(marker, index)

    def test_pages_workflow_runs_tests_before_deployment(self):
        workflow = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
        self.assertIn("python3 -m unittest discover -s tests -v", workflow)
        self.assertIn("actions/setup-node@v4", workflow)
        self.assertIn("jsdom@22.1.0", workflow)
        self.assertIn("node --test tests/*.js", workflow)
        self.assertIn("find . -type f -name '*.js'", workflow)
        self.assertIn("git diff --check", workflow)
        self.assertIn("needs: test", workflow)
        self.assertIn("actions/deploy-pages@v4", workflow)


if __name__ == "__main__":
    unittest.main()
