# EU+ Vida

Portal de aprendizagem aplicada para clareza pessoal, organização, desenvolvimento humano e rotina sustentável. A trilha tem **10 cursos × 7 módulos**, com aulas substantivas, atividades aplicadas, quizzes formativos, um Book preenchível por curso, mini-prova escrita e certificado local por curso.

## O que você encontra

Os cursos partem da observação da vida real e avançam por autoconhecimento, valores e escolhas, visão de vida, organização pessoal, atenção, hábitos, vínculos, aprendizagem, cuidado responsável e transições. Cada curso tem dedicação estimada de 6h50–9h: sete sessões de aproximadamente 50–60 minutos (5h50–7h) e uma entrega final aplicada de 1–2 horas. A soma para os dez cursos é 68h20–90h. A estimativa considera leitura/reflexão, atividade, registro escrito no Book e quiz; o tempo real varia conforme o contexto e o ritmo de cada pessoa. O campo `estimated_workload_hours` mantém o teto de 9h por curso.

Os sete registros de cada Book podem ser preenchidos e impressos em conjunto. A página “Meu volume” reúne os Books dos dez cursos em um volume imprimível. A mini-prova exige resposta própria de pelo menos 150 caracteres, justificativa de 80 caracteres e revisão dos três critérios. A tela de certificado exige os requisitos e consentimento explícito desmarcado por padrão; a emissão depende do status oficial aprovado e de consentimento confirmado. Nenhum registro permanente falso é criado.

O conteúdo abre diretamente, sem código de e-mail ou passe. O progresso e os Books ficam apenas em memória enquanto a página está aberta e podem ser perdidos ao recarregar ou fechar; sem essa autorização, não há salvamento em conta; A sincronização de conta é opcional, ativada somente após cadastro/login e autorização explícita; atualizações por e-mail são opt-in separado. Certificados e registros permanentes dependem do status oficial e de consentimentos explícitos; nenhum aceite é automático. A fonte única de privacidade AILs é https://ails.eumaisempresa.com.br/privacidade/.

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

O workflow em `.github/workflows/pages.yml` roda os testes antes de publicar no GitHub Pages. A fonte de publicação do repositório é GitHub Actions. Nesta versão, o progresso dos alunos permanece apenas em memória enquanto a página está aberta.
