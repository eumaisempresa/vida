#!/usr/bin/env python3
"""Compile complete course JSON sources into the portal manifest and module files."""
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "data" / "cursos-completos"
DATA_DIR = ROOT / "data"
MANIFEST_PATH = DATA_DIR / "cursos.json"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def normalize_assessment(course: dict, source: Path) -> dict:
    assessment = course["final_assessment"]
    for field in ("title", "challenge", "deliverable"):
        if not isinstance(assessment.get(field), str) or not assessment[field].strip():
            raise ValueError(f"{source.name}: final_assessment.{field} ausente")
    rubric = assessment.get("rubric")
    if not isinstance(rubric, list) or len(rubric) != 3:
        raise ValueError(f"{source.name}: mini-prova precisa de exatamente três critérios")
    normalized = []
    for item in rubric:
        if isinstance(item, str) and item.strip():
            normalized.append(item.strip())
        elif isinstance(item, dict):
            criterion = item.get("criterion")
            description = item.get("description")
            if not isinstance(criterion, str) or not criterion.strip() or not isinstance(description, str) or not description.strip():
                raise ValueError(f"{source.name}: critério estruturado incompleto")
            normalized.append(f"{criterion.strip()}: {description.strip()}")
        else:
            raise ValueError(f"{source.name}: critério da rubrica vazio ou inválido")
    return {**assessment, "rubric": normalized}


def validate_references(module: dict, source: Path, module_number: int) -> None:
    references = module.get("references", [])
    if not isinstance(references, list):
        raise ValueError(f"{source.name}, módulo {module_number}: references deve ser uma lista")
    for reference in references:
        if not isinstance(reference, dict):
            raise ValueError(f"{source.name}, módulo {module_number}: referência inválida")
        for field in ("label", "url", "description"):
            if not isinstance(reference.get(field), str) or not reference[field].strip():
                raise ValueError(f"{source.name}, módulo {module_number}: referência sem {field}")
        parsed = urlparse(reference["url"])
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError(f"{source.name}, módulo {module_number}: referência deve usar URL HTTPS")


def validate_course(course: dict, source: Path) -> dict:
    required = ("course_id", "title", "summary", "objective", "modules", "final_assessment")
    missing = [key for key in required if not course.get(key)]
    if missing:
        raise ValueError(f"{source.name}: campos ausentes: {', '.join(missing)}")
    workload = course.get("estimated_workload_hours")
    if type(workload) not in (int, float) or workload <= 0:
        raise ValueError(f"{source.name}: estimated_workload_hours deve ser um número positivo")
    if len(course["modules"]) != 7:
        raise ValueError(f"{source.name}: esperado exatamente sete módulos")
    for expected_number, module in enumerate(course["modules"], start=1):
        if module.get("number") != expected_number:
            raise ValueError(f"{source.name}: módulo {expected_number} fora de ordem")
        for field in ("title", "outcome", "lesson", "activity", "book_prompt"):
            if not isinstance(module.get(field), str) or not module[field].strip():
                raise ValueError(f"{source.name}, módulo {expected_number}: {field} vazio/ausente")
        quiz = module.get("quiz") or {}
        if not isinstance(quiz.get("question"), str) or not quiz["question"].strip():
            raise ValueError(f"{source.name}, módulo {expected_number}: pergunta do quiz ausente")
        options = quiz.get("options")
        if not isinstance(options, list) or len(options) != 4 or len(set(options)) != 4:
            raise ValueError(f"{source.name}, módulo {expected_number}: quiz precisa ter quatro alternativas distintas")
        if not all(isinstance(option, str) and option.strip() for option in options):
            raise ValueError(f"{source.name}, módulo {expected_number}: alternativa vazia/inválida")
        if not isinstance(quiz.get("answer_index"), int) or quiz["answer_index"] not in range(4):
            raise ValueError(f"{source.name}, módulo {expected_number}: answer_index inválido")
        if not isinstance(quiz.get("explanation"), str) or not quiz["explanation"].strip():
            raise ValueError(f"{source.name}, módulo {expected_number}: explicação do quiz ausente")
        validate_references(module, source, expected_number)
    return normalize_assessment(course, source)


def main() -> None:
    sources = sorted(SOURCE_DIR.glob("*.json"))
    if len(sources) != 10:
        raise ValueError(f"Esperados 10 cursos completos em {SOURCE_DIR}; encontrados {len(sources)}")
    loaded = [(read_json(path), path) for path in sources]
    loaded.sort(key=lambda pair: int(pair[0]["course_id"].split("-")[-1]))
    seen_ids: set[str] = set()
    manifest = []
    for course, source in loaded:
        final_assessment = validate_course(course, source)
        course_id = course["course_id"]
        if course_id in seen_ids:
            raise ValueError(f"ID de curso repetido: {course_id}")
        seen_ids.add(course_id)
        module_files = []
        for module in course["modules"]:
            file_name = f"cursos/{course_id}/modulo-{module['number']:02d}.json"
            payload = {**module, "course_id": course_id, "course_title": course["title"]}
            write_json(DATA_DIR / file_name, payload)
            module_files.append(file_name)
        manifest.append({
            "course_id": course_id,
            "slug": course.get("slug", course_id),
            "title": course["title"],
            "summary": course["summary"],
            "objective": course["objective"],
            "estimated_workload_hours": course["estimated_workload_hours"],
            "final_assessment": final_assessment,
            "module_files": module_files,
        })
    expected = {f"curso-{number:02d}" for number in range(1, 11)}
    if seen_ids != expected:
        raise ValueError("Os IDs devem ser curso-01 até curso-10")
    write_json(MANIFEST_PATH, manifest)
    print(f"Manifesto: {MANIFEST_PATH}")
    print(f"Cursos compilados: {len(manifest)}; módulos: {sum(len(course['module_files']) for course in manifest)}")


if __name__ == "__main__":
    main()
