# Dados curriculares

As fontes editoriais completas estão em `cursos-completos/<slug>.json`. Cada uma contém metadados do curso, sete módulos com microaulas e atividades, prompts de Book, quizzes e uma mini-prova.

O manifesto `cursos.json` e os arquivos `cursos/<curso-XX>/modulo-YY.json` são derivados. Para recompilá-los e validar a estrutura:

```bash
python3 scripts/build_curriculum.py
```

O compilador mantém a ordem dos módulos, valida os quatro itens de cada quiz e exporta os critérios das mini-provas em formato legível pela interface.
