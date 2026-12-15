# EU+ Vida

Portal de aprendizagem aplicada para clareza pessoal, organização, desenvolvimento humano e rotina sustentável. A trilha tem **10 cursos × 7 módulos**, com aulas substantivas, atividades aplicadas, quizzes formativos, um Book preenchível por curso, mini-prova escrita e certificado local por curso.

## O que você encontra

Os cursos partem da observação da vida real e avançam por autoconhecimento, valores e escolhas, visão de vida, organização pessoal, atenção, hábitos, vínculos, aprendizagem, cuidado responsável e transições. Cada curso tem carga estimada de nove horas: sete sessões de aproximadamente 50–60 minutos e uma entrega final aplicada de 1–2 horas. A estimativa considera leitura/reflexão, atividade, registro escrito no Book e quiz; o tempo real varia conforme o contexto e o ritmo de cada pessoa.

Os sete registros de cada Book podem ser preenchidos e impressos em conjunto. A página “Meu volume” reúne os Books dos dez cursos em um volume imprimível. A mini-prova exige resposta própria de pelo menos 150 caracteres, justificativa de 80 caracteres e revisão dos três critérios. O certificado só aparece após os sete testes, sete registros de Book com pelo menos 80 caracteres e a mini-prova completa. É um registro local de conclusão, não diploma ou credencial oficial.

O progresso e os Books são salvos no navegador (`euplus.vida.progress.v1`) e podem ser baixados como cópia JSON. Ainda não há sincronização em nuvem; os dados permanecem locais até a definição de uma URL de backend.

## Abrir localmente

Na pasta do projeto, inicie um servidor HTTP:

```bash
python3 -m http.server 8000
```

Abra `http://localhost:8000`. O portal carrega manifesto e módulos em JSON e, por isso, precisa ser aberto por HTTP, não diretamente como `file://`.

## Estrutura

- `index.html`, `styles.css`, `app.js`, `progress.js`: interface, identidade, navegação e regras de progresso.
- `data/cursos-completos/*.json`: fontes editoriais completas de cada curso.
- `data/cursos.json`: manifesto derivado.
- `data/cursos/curso-XX/modulo-YY.json`: módulos individuais usados pelo portal.
- `scripts/build_curriculum.py`: compilador e validador de estrutura.
- `tests/`: testes de currículo, progresso e experiência.

## Validar

```bash
python3 scripts/build_curriculum.py
python3 -m unittest discover -s tests -v
node --test tests/test_progress.js
node --check app.js
```

## Publicação

O workflow em `.github/workflows/pages.yml` roda os testes antes de publicar no GitHub Pages. A fonte de publicação do repositório é GitHub Actions. O progresso dos alunos continua no próprio navegador.
