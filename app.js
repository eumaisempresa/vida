(() => {
  'use strict';

  const STORAGE_KEY = 'euplus.vida.progress.v1';
  const QUIZ_REORDER = {
    'curso-01': { '4': [3, 0, 1, 2], '7': [0, 2, 1, 3] },
    'curso-02': { '4': [1, 0, 2, 3] },
    'curso-03': { '5': [0, 1, 3, 2], '6': [0, 1, 3, 2] },
    'curso-04': { '2': [1, 0, 2, 3], '3': [1, 0, 2, 3], '5': [0, 3, 1, 2] },
    'curso-05': { '5': [1, 0, 2, 3], '6': [1, 0, 2, 3] },
    'curso-06': { '3': [3, 1, 2, 0], '4': [1, 0, 2, 3], '5': [0, 2, 1, 3] },
    'curso-07': { '1': [0, 2, 1, 3], '2': [0, 1, 3, 2], '3': [1, 2, 3, 0] },
    'curso-10': { '2': [0, 2, 1, 3], '3': [0, 1, 3, 2], '4': [1, 2, 3, 0] },
  };
  const MIN_BOOK_CHARS = EUPlusProgress.MIN_BOOK_CHARS;
  const MIN_ASSESSMENT_CHARS = EUPlusProgress.MIN_ASSESSMENT_CHARS;
  const app = document.getElementById('app');
  const saveStatus = document.getElementById('save-status');
  let courses = [];
  let accessMode = 'temporary';
  let accountIdentity = null;
  let credentialContextGeneration = 0;
  let syncStatus = 'unconfirmed';
  let acceptIssuedCredentials = true;
  // Credenciais privadas ficam somente em memória; nunca entram no progresso, exportação, URL ou logs.
  let privateRevocationCredentials = [];
  let state = emptyState();
  let pendingRouteFocusHash = location.hash && location.hash !== '#trilha' ? location.hash : null;

  const CONTRIBUTION_MESSAGE = 'Você recebeu aqui conteúdo de qualidade, do tipo que normalmente custaria alto. Nós disponibilizamos para você crescer, com o EU+ ao seu lado, sem colocar preço no valor do seu desenvolvimento. Se a gratidão pelo que aprendeu te move, faça uma contribuição voluntária pelo link. E compartilhe e divulgue nossas trilhas de formação, para que outras pessoas também recebam.';

  function emptyState() {
    return { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {}, quizRevision: 2 };
  }

  function bookPersistenceMessage() {
    if (accessMode !== 'account') return 'Esta conta não está ativa nesta tela. As respostas ficam somente nesta sessão e podem ser perdidas ao recarregar ou fechar.';
    if (syncStatus === 'confirmed') return 'Conta autenticada: o andamento foi sincronizado e o último salvamento foi confirmado pelo serviço.';
    if (syncStatus === 'pending') return 'Conta autenticada: salvamento em andamento; a confirmação do serviço ainda não chegou.';
    if (syncStatus === 'error') return 'Conta autenticada, mas o último salvamento não foi confirmado. As respostas podem ser perdidas ao recarregar ou fechar.';
    return 'Conta autenticada, mas o consentimento de salvamento não foi confirmado; o andamento permanece local/não sincronizado e pode ser perdido ao recarregar ou fechar.';
  }

  function persist(message) {
    if (typeof recordCompletionDates === 'function') recordCompletionDates();
    if (accessMode === 'account') {
      // Progresso de conta só é persistido pelo servidor após consentimento e confirmação.
      // A chave histórica local não é associada a uma identidade verificada: não ler nem gravar nela.
      if (!message) syncStatus = 'pending';
      saveStatus.textContent = message || bookPersistenceMessage();
    } else {
      saveStatus.textContent = 'Seu progresso ainda não está sendo salvo na sua conta. Se fechar ou recarregar esta página, as respostas podem se perder.';
    }
    dispatchLearningChange('persist');
  }


  const LEARNING_SECTIONS = ['modules', 'books', 'assessments', 'certificates', 'profile', 'journey'];

  function cloneLearningState(value) { return JSON.parse(JSON.stringify(value)); }
  function isLearningSection(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
  function validateLearningState(snapshot) {
    return snapshot !== null && typeof snapshot === 'object' && !Array.isArray(snapshot)
      && LEARNING_SECTIONS.every((section) => Object.prototype.hasOwnProperty.call(snapshot, section) && isLearningSection(snapshot[section]));
  }
  // Shared/legacy localStorage copies are never attributable to a verified identity.

  function dispatchLearningChange(source, requiresConsent = false) {
    window.dispatchEvent(new CustomEvent('euplus:learning-change', {
      detail: { source, requiresConsent }
    }));
  }

  function getLearningState() {
    const snapshot = {};
    LEARNING_SECTIONS.forEach((section) => { snapshot[section] = cloneLearningState(state[section] || {}); });
    return snapshot;
  }

  function replaceLearningState(snapshot, isCurrent) {
    if (typeof isCurrent === 'function' && !isCurrent()) return false;
    if (!validateLearningState(snapshot)) return false;
    let nextState;
    try {
      nextState = { ...emptyState(), ...cloneLearningState(snapshot) };
    } catch (error) {
      saveStatus.textContent = 'O navegador não conseguiu restaurar os dados. O estado atual foi preservado.';
      return false;
    }
    if (typeof isCurrent === 'function' && !isCurrent()) return false;
    state = nextState;
    render();
    return true;
  }

  function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function link(label, href, className = 'button button-secondary') {
    const a = el('a', className, label);
    a.href = href;
    return a;
  }

  function actionButton(label, className, callback) {
    const button = el('button', className, label);
    button.type = 'button';
    button.addEventListener('click', callback);
    return button;
  }

  function validRevocationCredential(value) { return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value.trim()); }
  function issuedRevocationCredential(result) { const source = result && typeof result === 'object' ? result : {}; const token = [source.displayRevocationToken, source.revocationToken, source.revocationCredential].find(validRevocationCredential); return token ? token.trim().toLowerCase() : ''; }
  function privateCredentialPanel() {
    const section = el('section', 'private-credential-panel no-print'); section.setAttribute('aria-labelledby', 'private-credential-title');
    section.append(el('h2', '', 'Revogar exibição pública dos certificados desta conta'), el('p', '', 'A credencial abaixo é privada, não é um código público e não é salva no andamento desta trilha. Usá-la revoga a exibição pública dos certificados associados, sem apagar certificados ou registros.'), el('p', 'field-help', 'Este recurso pode ser usado sem sessão após limpar o vínculo da conta. A credencial só será enviada por uma integração explicitamente disponível e nunca é registrada nesta página.'));
    const reveal = el('div', 'private-credential-reveal'); privateRevocationCredentials.forEach((token, index) => { const item = el('div', 'private-credential-item'); const code = el('code', 'private-credential-value', token); code.setAttribute('aria-label', `Credencial privada ${index + 1}`); item.append(code); reveal.append(item); }); if (!privateRevocationCredentials.length) reveal.append(el('p', 'field-help', 'Nenhuma credencial está sendo exibida nesta tela. Ela só aparece imediatamente após uma emissão que a devolva explicitamente.'));
    const label = el('label', 'field-label', 'Credencial privada para usar depois'); label.htmlFor = 'revocation-credential-input'; const input = el('input', 'text-input'); input.id = label.htmlFor; input.type = 'password'; input.autocomplete = 'off'; input.maxLength = 64; input.spellcheck = false;
    const status = el('p', 'private-status-line'); status.setAttribute('role', 'status');
    const revoke = actionButton('Revogar exibição pública', 'button button-secondary', () => { const token = input.value.trim(); if (!validRevocationCredential(token)) { status.textContent = 'Informe uma credencial privada válida de 64 caracteres hexadecimais.'; input.focus(); return; } const handler = window.EUPlusCertificateRevocationClient; const fn = handler && (handler.revokeByToken || handler.revokeCertificateDisplayByToken); if (typeof fn !== 'function') { status.textContent = 'A integração de revogação está indisponível; a credencial não foi enviada.'; return; } revoke.disabled = true; Promise.resolve(fn.call(handler, token)).then((result) => { status.textContent = result && result.revoked === true ? 'Exibição pública revogada.' : 'A credencial não foi aceita; nada foi alterado.'; }).catch(() => { status.textContent = 'Não foi possível revogar agora; a credencial não foi registrada nesta página.'; }).finally(() => { revoke.disabled = false; }); });
    section.append(reveal, label, input, revoke, status); return section;
  }
  function receiveIssuedCertificate(result) {
    const source = result && typeof result === 'object' ? result : {};
    const deliveredIdentity = source.accountIdentity || source.identityKey;
    const deliveredGeneration = source.credentialContextGeneration;
    // A ponte pode entregar uma resposta tardia sem carregar a identidade de origem.
    // Em uma conta ativa, aceitar esse retorno anexaria uma emissão de A à sessão de B.
    if (!acceptIssuedCredentials || (accessMode === 'account' && deliveredIdentity !== accountIdentity) || (deliveredIdentity && deliveredIdentity !== accountIdentity) || (deliveredGeneration !== undefined && deliveredGeneration !== credentialContextGeneration)) return false;
    const token = issuedRevocationCredential(result);
    if (!token || privateRevocationCredentials.includes(token)) return false;
    privateRevocationCredentials = [...privateRevocationCredentials, token];
    if (location.hash.startsWith('#certificado/')) render();
    return true;
  }

  function contributionInvitation() {
    const section = el('section', 'contribution-panel no-print');
    section.setAttribute('aria-label', 'Contribuição voluntária e compartilhamento');
    section.appendChild(el('p', 'contribution-message', CONTRIBUTION_MESSAGE));
    const actions = el('div', 'contribution-actions');
    const contribute = link('Contribuição voluntária', 'https://www.asaas.com/000/c/sn1pse2obv3fpi7w', 'button button-primary');
    const note = el('p', 'contribution-link-note', 'A contribuição é opcional e não condiciona acesso, andamento ou certificado.');
    note.id = 'contribution-link-note';
    contribute.setAttribute('aria-describedby', note.id);
    const status = el('p', 'status-line');
    status.setAttribute('role', 'status');
    const share = actionButton('Compartilhar esta trilha', 'button button-primary', async () => {
      const url = `${window.location.origin}${window.location.pathname}`;
      try {
        if (window.navigator.share) {
          await window.navigator.share({ title: document.title, text: CONTRIBUTION_MESSAGE, url });
          status.textContent = 'Obrigado por compartilhar as trilhas EU+.';
          return;
        }
        if (window.navigator.clipboard?.writeText) {
          await window.navigator.clipboard.writeText(url);
          status.textContent = 'Link da trilha copiado; compartilhe com quem possa se interessar.';
          return;
        }
        window.prompt('Copie o link da trilha para compartilhar:', url);
        status.textContent = 'Link da trilha pronto para copiar.';
      } catch (error) {
        status.textContent = error?.name === 'AbortError' ? 'Compartilhamento cancelado.' : 'Não foi possível compartilhar agora. Tente copiar o endereço da página.';
      }
    });
    actions.append(contribute, share);
    section.append(actions, note, status);
    return section;
  }

  function sectionHeading(eyebrow, title, copy) {
    const header = el('div', 'section-head');
    const lead = document.createElement('div');
    lead.append(el('p', 'eyebrow', eyebrow), el('h2', '', title));
    header.appendChild(lead);
    if (copy) header.appendChild(el('p', '', copy));
    return header;
  }

  function courseById(id) {
    return courses.find((course) => course.course_id === id);
  }

  function moduleState(courseId, moduleNumber) {
    return state.modules[courseId]?.[String(moduleNumber)] || {};
  }

  function ensureObject(parent, key, childKey) {
    if (!parent[key] || typeof parent[key] !== 'object') parent[key] = {};
    if (childKey && (!parent[key][childKey] || typeof parent[key][childKey] !== 'object')) parent[key][childKey] = {};
    return childKey ? parent[key][childKey] : parent[key];
  }

  function bookValue(courseId, moduleNumber) {
    return state.books[courseId]?.[String(moduleNumber)] || '';
  }

  function courseProgress(course) {
    return EUPlusProgress.courseProgress(course, state);
  }

  function recordCompletionDates() {
    if (!courses.length) return;
    const certificates = ensureObject(state, 'certificates');
    courses.forEach((course) => {
      if (courseProgress(course).complete && !certificates[course.course_id]?.completedAt) {
        certificates[course.course_id] = { ...certificates[course.course_id], completedAt: new Date().toISOString() };
      }
    });
  }

  function hasLearnerProgress() {
    return ['modules', 'books', 'assessments'].some((key) => Object.values(state[key] || {}).some((entry) => {
      if (typeof entry === 'string') return entry.trim().length > 0;
      return entry && typeof entry === 'object' && Object.keys(entry).length > 0;
    }));
  }

  function nextPendingStep() {
    if (!hasLearnerProgress()) return null;
    for (const course of courses) {
      const progress = courseProgress(course);
      if (progress.complete) continue;
      for (const module of course.modules) {
        const passed = moduleState(course.course_id, module.number).passed === true;
        const bookComplete = EUPlusProgress.hasMinimumText(bookValue(course.course_id, module.number), MIN_BOOK_CHARS);
        if (!passed || !bookComplete) {
          return { href: `#curso/${course.course_id}/modulo/${module.number}`, title: `${course.title} · módulo ${module.number}` };
        }
      }
      if (!progress.assessment) return { href: `#prova/${course.course_id}`, title: `${course.title} · mini-prova` };
    }
    return { href: '#volume', title: 'volume final da trilha' };
  }

  function progressBar(value, label) {
    const wrapper = el('div', 'progress-wrap');
    const track = el('div', 'progress-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(value));
    const fill = el('div', 'progress-fill');
    fill.style.width = `${value}%`;
    track.appendChild(fill);
    wrapper.appendChild(track);
    return wrapper;
  }

  function setMain(content) {
    app.replaceChildren(content);
    if (['#euplus-sync-root', '#acesso'].includes(location.hash)) {
      const accessRoot = document.getElementById('euplus-sync-root');
      if (accessRoot) {
        accessRoot.scrollIntoView({ block: 'start', behavior: 'instant' });
        accessRoot.setAttribute('tabindex', '-1');
        accessRoot.focus({ preventScroll: true });
        pendingRouteFocusHash = null;
        return;
      }
      if (!content.classList.contains('loading-panel')) {
        app.focus({ preventScroll: true });
        pendingRouteFocusHash = null;
      }
      return;
    }
    if (location.hash && location.hash !== '#trilha') app.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    if (pendingRouteFocusHash === location.hash && !content.classList.contains('loading-panel')) {
      app.focus({ preventScroll: true });
      pendingRouteFocusHash = null;
    }
  }

  function renderHome() {
    const page = document.createElement('div');
    const hero = el('section', 'hero');
    const inner = el('div', 'hero-inner');
    const heroCopy = document.createElement('div');
    heroCopy.append(
      el('p', 'eyebrow', 'EU+ VIDA · CLAREZA · ORGANIZAÇÃO PESSOAL'),
      el('h1', '', 'Mais clareza. Mais espaço. Mais vida.'),
      el('p', 'hero-intro', 'Uma trilha prática para ampliar clareza pessoal, organizar compromissos, desenvolver recursos e construir rotinas sustentáveis. Observe sua realidade, faça escolhas coerentes, cuide da atenção e revise seus próximos passos no seu próprio ritmo.'),
    );
    const actions = el('div', 'hero-actions');
    const continueStep = nextPendingStep();
    if (continueStep) {
      actions.append(link('Continuar de onde parei →', continueStep.href, 'button button-primary'));
      actions.appendChild(el('span', 'progress-label continue-hint', `Próxima etapa: ${continueStep.title}`));
    }
    actions.append(link('Começar pelo Curso 1 →', `#curso/${courses[0].course_id}`, continueStep ? 'button button-dark' : 'button button-primary'), actionButton('Ver os 10 cursos', 'button button-dark', () => document.getElementById('lista-cursos')?.scrollIntoView({ behavior: 'smooth' })));
    heroCopy.appendChild(actions);
    const totalPassed = courses.reduce((sum, course) => sum + courseProgress(course).modules, 0);
    const totalModules = courses.reduce((sum, course) => sum + course.modules.length, 0);
    const finishedCourses = courses.filter((course) => courseProgress(course).complete).length;
    const stat = el('aside', 'hero-stat');
    stat.setAttribute('aria-label', 'Resumo da jornada');
    stat.append(el('strong', '', '10'), el('span', '', 'cursos para cultivar clareza pessoal, desenvolvimento e rotinas sustentáveis'), el('small', '', `${finishedCourses} de 10 cursos com mini-prova local concluída · ${totalPassed} de ${totalModules} testes respondidos corretamente`));
    inner.append(heroCopy, stat);
    hero.appendChild(inner);
    page.appendChild(hero);

    const summary = el('section', 'overview-panel');
    const overviewTop = el('div', 'overview-top');
    const totalText = el('strong', '', `${totalPassed} de ${totalModules} testes de módulo aprovados`);
    const percent = totalModules ? Math.round((totalPassed / totalModules) * 100) : 0;
    overviewTop.append(totalText, el('span', '', `${percent}% da trilha`));
    summary.append(overviewTop, progressBar(percent, 'Progresso total dos testes de módulo'), el('p', 'progress-label', 'Cada curso inclui uma mini-prova aplicada. O serviço de validação confirma os requisitos oficiais para a emissão; a confirmação não garante resultado e não remove os gates de consentimento e status.'));
    page.appendChild(summary);

    const content = el('div', 'content-wrap');
    content.id = 'lista-cursos';
    content.appendChild(sectionHeading('O PERCURSO', 'Do autoconhecimento à continuidade pessoal', 'A trilha percorre autoconhecimento, valores, visão de vida, organização pessoal, atenção, hábitos, comunicação, aprendizagem, cuidado responsável e transições. Siga a sequência ou abra o tema que mais ajuda sua vida cotidiana agora.'));
    const grid = el('div', 'course-grid');
    courses.forEach((course, index) => {
      const progress = courseProgress(course);
      const card = el('article', 'course-card');
      const top = el('div', 'course-card-top');
      top.append(el('span', 'course-number', `CURSO ${String(index + 1).padStart(2, '0')} · ${course.modules.length} MÓDULOS`), el('span', 'pill', progress.complete ? 'Concluído' : `${progress.modules}/${progress.total} testes`));
      card.append(top, el('h3', '', course.title), el('p', '', course.summary));
      const mini = el('div', 'progress-mini');
      const activityStatus = progress.complete ? 'Mini-prova local concluída. Book e quizzes continuam opcionais.' : `${progress.books}/7 registros do Book · mini-prova ${progress.assessment ? 'concluída' : 'pendente'} (atividades opcionais)`;
      mini.append(progressBar(Math.round(progress.modules / progress.total * 100), `Progresso em ${course.title}`), el('p', 'progress-label', activityStatus));
      const courseLink = link(progress.complete ? 'Revisar curso' : 'Abrir curso →', `#curso/${course.course_id}`, 'button button-secondary');
      card.append(mini, courseLink);
      card.tabIndex = 0;
      card.setAttribute('role', 'link');
      card.addEventListener('click', (event) => { if (!event.target.closest('a,button,input,textarea')) window.location.hash = `#curso/${course.course_id}`; });
      card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); window.location.hash = `#curso/${course.course_id}`; } });
      grid.appendChild(card);
    });
    content.appendChild(grid);

    const steps = el('section', 'learning-steps');
    [['01 · Observe','Reconheça seus papéis, valores e circunstâncias sem rótulos.'],['02 · Organize','Escolha compromissos, atenção e rotinas possíveis para seu contexto.'],['03 · Revise','Experimente, aprenda com evidências e ajuste seu próximo passo.']].forEach(([title, copy]) => {
      const card = el('article', 'step-card');
      card.append(el('strong', '', title), el('p', '', copy));
      steps.appendChild(card);
    });
    content.appendChild(steps);
    page.appendChild(content);
    setMain(page);
  }

  function renderCourse(course) {
    const progress = courseProgress(course);
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ VIDA · ${course.course_id.replace('curso-', 'CURSO ')}`), el('h1', '', course.title), el('p', '', course.summary), el('p', '', course.objective));
    const meta = el('div', 'course-meta');
    meta.append(el('span', 'pill', '7 módulos'), el('span', 'pill', '1 teste por módulo'), el('span', 'pill', 'Book preenchível'), el('span', 'pill', 'Mini-prova aplicada'));
    heading.appendChild(meta);
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('Abrir o Book do curso', `#book/${course.course_id}`), link(progress.complete ? 'Ver certificado' : 'Requisitos do certificado', `#certificado/${course.course_id}`), link('Voltar à trilha de formação', '#trilha'));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap narrow');
    const percent = Math.round(progress.modules / progress.total * 100);
    const summary = el('section', 'panel');
    summary.append(el('div', 'overview-top'), progressBar(percent, `Progresso em ${course.title}`), el('p', 'progress-label', `${progress.modules} de 7 testes aprovados · ${progress.books} de 7 atividades do Book preenchidas · mini-prova ${progress.assessment ? 'concluída' : 'pendente'}`));
    wrap.appendChild(summary);
    wrap.appendChild(sectionHeading('SETE PASSOS', 'Escolha um módulo e aplique à sua vida', 'Leia a microaula, experimente a atividade e responda ao teste. Suas anotações ficam no Book deste curso.'));
    const list = el('div', 'module-list');
    course.modules.forEach((module) => {
      const passed = moduleState(course.course_id, module.number).passed;
      const card = el('article', `module-card${passed ? ' is-done' : ''}`);
      card.append(el('span', 'module-index', passed ? '✓' : String(module.number)));
      const info = document.createElement('div');
      info.append(el('h3', '', module.title), el('p', '', module.outcome));
      const moduleLink = link(passed ? 'Revisar módulo' : 'Abrir módulo →', `#curso/${course.course_id}/modulo/${module.number}`, 'button button-secondary');
      card.append(info, moduleLink);
      card.tabIndex = 0;
      card.setAttribute('role', 'link');
      card.addEventListener('click', (event) => { if (!event.target.closest('a,button,input,textarea')) window.location.hash = `#curso/${course.course_id}/modulo/${module.number}`; });
      card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); window.location.hash = `#curso/${course.course_id}/modulo/${module.number}`; } });
      list.appendChild(card);
    });
    wrap.appendChild(list);
    const assessment = el('section', 'assessment-card');
    assessment.append(el('p', 'eyebrow', 'FECHAMENTO DO CURSO'), el('h2', '', course.final_assessment.title), el('p', '', course.final_assessment.challenge), el('p', '', 'A mini-prova integra os aprendizados à sua vida cotidiana: registre uma decisão, prática ou plano pessoal e revise-o pelos critérios apresentados.'));
    assessment.appendChild(link(progress.assessment ? 'Revisar mini-prova' : 'Fazer mini-prova aplicada →', `#prova/${course.course_id}`, 'button button-secondary'));
    wrap.appendChild(assessment);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderModule(course, module) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `${course.title} · MÓDULO ${module.number} DE 7`), el('h1', '', module.title), el('p', '', module.outcome));
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap');
    const layout = el('div', 'module-layout');
    const main = el('article', 'panel lesson-copy');
    main.append(el('p', 'eyebrow', 'MICROAULA'), el('h2', '', 'Uma prática para observar na vida cotidiana'));
    module.lesson.split(/\n\s*\n/).filter(Boolean).forEach((paragraph) => main.appendChild(el('p', '', paragraph)));
    const activity = el('section', 'callout');
    activity.append(el('h3', '', 'Experimente agora'), el('p', '', module.activity));
    main.appendChild(activity);
    if (Array.isArray(module.references) && module.references.length) {
      const references = el('section', 'reference-panel');
      references.appendChild(el('h3', '', 'Fontes oficiais para consulta'));
      const referenceList = el('ul', 'reference-list');
      module.references.forEach((reference) => {
        try {
          const url = new URL(reference.url);
          if (url.protocol !== 'https:') return;
          const item = document.createElement('li');
          const anchor = el('a', 'reference-link', reference.label || url.hostname);
          anchor.href = url.href;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          item.appendChild(anchor);
          if (reference.description) item.appendChild(el('p', 'field-help', reference.description));
          referenceList.appendChild(item);
        } catch (error) {
          return;
        }
      });
      if (referenceList.childElementCount) references.appendChild(referenceList);
      if (referenceList.childElementCount) main.appendChild(references);
    }
    const bookLabel = el('label', 'field-label', 'Registre no Book deste curso');
    const bookPersistence = accessMode === 'account' ? bookPersistenceMessage() : 'A resposta fica apenas enquanto esta página está aberta e pode ser perdida ao recarregar ou fechar; o salvamento em conta está indisponível.';
    const bookHelp = el('p', 'field-help', `${bookPersistence} Para contar como atividade concluída, registre ao menos ${MIN_BOOK_CHARS} caracteres; você pode editar depois e imprimir ou salvar o Book em PDF.`);
    const bookArea = el('textarea', 'text-area');
    bookArea.id = 'book-answer';
    bookArea.value = bookValue(course.course_id, module.number);
    bookArea.minLength = MIN_BOOK_CHARS;
    bookLabel.htmlFor = bookArea.id;
    const bookCount = el('p', 'char-count');
    bookCount.setAttribute('role', 'status');
    bookCount.setAttribute('aria-live', 'polite');
    const updateBookCount = () => {
      const length = bookArea.value.trim().length;
      bookCount.textContent = `${length} de ${MIN_BOOK_CHARS} caracteres mínimos`;
      bookCount.className = length >= MIN_BOOK_CHARS ? 'char-count is-valid' : 'char-count';
    };
    updateBookCount();
    main.append(bookLabel, el('p', 'book-prompt', module.book_prompt), bookArea, bookCount, bookHelp);
    bookArea.addEventListener('input', () => {
      const book = ensureObject(state, 'books');
      ensureObject(book, course.course_id)[String(module.number)] = bookArea.value;
      updateBookCount();
      persist();
    });

    const side = el('aside', 'panel');
    side.append(el('p', 'eyebrow', 'TESTE DO MÓDULO'), el('h2', '', 'Confira seu entendimento'));
    const form = document.createElement('form');
    const quizId = `quiz-${course.course_id}-${module.number}`;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'quiz-options';
    const legend = el('legend', '', module.quiz.question);
    fieldset.appendChild(legend);
    const saved = moduleState(course.course_id, module.number);
    const pendingNotice = el('p', 'status-line pending-test-notice', 'Teste do módulo pendente. Você pode avançar sem concluí-lo; quizzes, Books e atividades são opcionais e não são exigidos para o certificado.');
    pendingNotice.setAttribute('role', 'note');
    pendingNotice.hidden = saved.passed === true;
    const hasPriorAnswer = saved.selected !== undefined && saved.selected !== null;
    const quizOrder = EUPlusProgress.isValidOptionOrder(saved.order, module.quiz.options.length)
      ? saved.order
      : (hasPriorAnswer || saved.passed ? module.quiz.options.map((_, index) => index) : EUPlusProgress.shuffleOptionOrder(module.quiz.options.length));
    quizOrder.forEach((optionIndex) => {
      const option = module.quiz.options[optionIndex];
      const label = el('label', 'quiz-option');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = quizId;
      input.value = String(optionIndex);
      input.checked = Number(saved.selected) === optionIndex;
      label.append(input, el('span', '', option));
      fieldset.appendChild(label);
    });
    const feedback = el('p', 'status-line');
    feedback.setAttribute('role', 'status');
    const priorFeedback = () => {
      if (saved.passed) return;
      if (saved.selected !== undefined && saved.selected !== null) {
        feedback.className = 'feedback error';
        feedback.textContent = `Resposta registrada. ${module.quiz.explanation} Revise a microaula e tente novamente.`;
      }
    };
    priorFeedback();
    form.append(fieldset, actionButton('Conferir resposta', 'button', () => {}), feedback);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const checked = form.querySelector('input[type="radio"]:checked');
      if (!checked) {
        feedback.className = 'status-line';
        feedback.textContent = 'Escolha uma opção para conferir.';
        return;
      }
      const selected = Number(checked.value);
      const progress = ensureObject(state, 'modules');
      const courseModules = ensureObject(progress, course.course_id);
      const old = courseModules[String(module.number)] || {};
      const correct = selected === module.quiz.answer_index;
      courseModules[String(module.number)] = { ...old, order: quizOrder, selected, passed: old.passed === true || correct };
      const passed = courseModules[String(module.number)].passed;
      persist(correct ? 'Teste aprovado e progresso atualizado neste navegador.' : 'Resposta registrada. Revise e tente novamente.');
      feedback.className = correct ? 'feedback' : 'feedback error';
      feedback.textContent = correct ? `Resposta adequada. ${module.quiz.explanation}` : `Ainda não. ${module.quiz.explanation} Revise a microaula e tente outra opção.`;
      const index = side.querySelector('.module-status');
      if (index) index.textContent = passed ? 'Módulo concluído' : 'Teste pendente';
      if (correct) pendingNotice.hidden = true;
      if (correct) checked.focus();
    });
    const submit = form.querySelector('button');
    submit.type = 'submit';
    side.appendChild(form);
    const moduleStatus = el('p', 'module-status status-line', saved.passed ? 'Módulo concluído' : 'Teste pendente');
    side.appendChild(moduleStatus);
    layout.append(main, side);
    wrap.appendChild(layout);
    wrap.appendChild(pendingNotice);

    const nav = el('div', 'actions-row no-print');
    const prev = course.modules.find((item) => item.number === module.number - 1);
    const next = course.modules.find((item) => item.number === module.number + 1);
    if (prev) nav.appendChild(link('← Módulo anterior', `#curso/${course.course_id}/modulo/${prev.number}`));
    if (next) nav.appendChild(link('Próximo módulo →', `#curso/${course.course_id}/modulo/${next.number}`));
    else nav.appendChild(link('Mini-prova aplicada →', `#prova/${course.course_id}`));
    wrap.appendChild(nav);
    page.appendChild(wrap);
    setMain(page);
  }

  function profileField(labelText, key, placeholder = '') {
    const label = el('label', 'field-label', labelText);
    const input = el('input', 'text-input');
    input.type = 'text';
    input.value = state.profile[key] || '';
    input.placeholder = placeholder;
    input.addEventListener('input', () => {
      state.profile[key] = input.value;
      persist();
    });
    label.htmlFor = `profile-${key}`;
    input.id = `profile-${key}`;
    const group = document.createElement('div');
    group.append(label, input);
    return group;
  }

  function textAreaField(labelText, value, placeholder, onInput, id, minimum = 0) {
    const group = document.createElement('div');
    const label = el('label', 'field-label', labelText);
    const area = el('textarea', 'text-area');
    area.id = id;
    area.value = value || '';
    if (placeholder) area.placeholder = placeholder;
    if (minimum > 0) area.minLength = minimum;
    label.htmlFor = id;
    if (minimum > 0) {
      const count = el('p', 'char-count');
      count.setAttribute('role', 'status');
      count.setAttribute('aria-live', 'polite');
      const updateCount = () => {
        const length = area.value.trim().length;
        count.textContent = `${length} de ${minimum} caracteres mínimos`;
        count.className = length >= minimum ? 'char-count is-valid' : 'char-count';
      };
      updateCount();
      area.addEventListener('input', () => { updateCount(); onInput(area.value); });
      group.append(label, area, count, el('p', 'field-help', `Registre uma resposta própria com pelo menos ${minimum} caracteres para concluir esta atividade.`));
    } else {
      area.addEventListener('input', () => onInput(area.value));
      group.append(label, area);
    }
    return group;
  }

  function renderBook(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.classList.add('no-print');
    heading.append(el('p', 'eyebrow', `EU+ VIDA · BOOK DO CURSO`), el('h1', '', course.title), el('span', 'optional-badge', 'OPCIONAL · não é requisito de certificado'), el('p', '', `Este caderno reúne suas respostas dos sete módulos. ${bookPersistenceMessage()} Você também pode imprimir ou salvar o Book em PDF.`));
    const actions = el('div', 'heading-actions no-print');
    actions.append(actionButton('Imprimir / salvar em PDF', 'button button-primary', () => window.print()), link('Voltar ao curso', `#curso/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap narrow');
    const cover = el('section', 'book-cover print-document');
    cover.append(el('p', 'eyebrow', 'CADERNO DE TRABALHO'), el('h2', '', `Book · ${course.title}`), el('p', '', 'Registre progressivamente suas observações, escolhas, práticas, limites e próximos passos, preservando evidências do que aprendeu e do que ainda deseja compreender.'));
    const coverGrid = el('div', 'book-cover-grid');
    const nameGroup = profileField('Nome (opcional)', 'name', 'Como gostaria de identificar este caderno');
    const projectGroup = profileField('Contexto pessoal (opcional)', 'context', 'Como identificar este caderno');
    coverGrid.append(nameGroup, projectGroup);
    cover.appendChild(coverGrid);
    wrap.appendChild(cover);
    course.modules.forEach((module) => {
      const section = el('section', 'book-module print-document');
      section.append(el('p', 'eyebrow', `MÓDULO ${String(module.number).padStart(2, '0')}`), el('h3', '', module.title), el('p', 'book-prompt', module.book_prompt));
      const label = el('label', 'field-label', 'Minha resposta / registro');
      const area = el('textarea', 'text-area');
      area.id = `book-${course.course_id}-${module.number}`;
      area.value = bookValue(course.course_id, module.number);
      area.minLength = MIN_BOOK_CHARS;
      label.htmlFor = area.id;
      const count = el('p', 'char-count');
      count.setAttribute('role', 'status');
      count.setAttribute('aria-live', 'polite');
      const updateCount = () => {
        const length = area.value.trim().length;
        count.textContent = `${length} de ${MIN_BOOK_CHARS} caracteres mínimos`;
        count.className = length >= MIN_BOOK_CHARS ? 'char-count is-valid' : 'char-count';
      };
      updateCount();
      area.addEventListener('input', () => {
        ensureObject(state, 'books', course.course_id)[String(module.number)] = area.value;
        updateCount();
        persist();
      });
      section.append(label, area, count, el('p', 'field-help', `A atividade conta como concluída a partir de ${MIN_BOOK_CHARS} caracteres.`));
      wrap.appendChild(section);
    });
    const closing = el('section', 'book-module print-document');
    closing.append(el('p', 'eyebrow', 'SÍNTESE DO CURSO'), el('h3', '', 'O que mudou no meu entendimento?'));
    closing.appendChild(textAreaField('O que aprendi, o que continua incerto e qual será meu próximo passo?', state.journey[course.course_id] || '', 'Registre sua síntese e uma ação que pretende experimentar.', (value) => { state.journey[course.course_id] = value; persist(); }, `journey-${course.course_id}`));
    wrap.appendChild(closing);
    page.appendChild(wrap);
    setMain(page);
  }

  function showFinalAvailabilityStatus(course, heading) {
    const status = el('p', 'status-line', 'Consultando disponibilidade da prova final…');
    status.setAttribute('role', 'status');
    heading.appendChild(status);
    const client = window.EUPlusFinalAvailabilityClient;
    if (!client || typeof client.getFinalAvailabilityReadOnly !== 'function') {
      status.textContent = 'Não foi possível confirmar a disponibilidade da prova final agora.';
      return;
    }
    try {
      Promise.resolve(client.getFinalAvailabilityReadOnly(course.course_id)).then((result) => {
        status.textContent = result && result.available === true
          ? 'Disponibilidade da prova final confirmada pela ponte.'
          : result && result.available === false
            ? 'A prova final não está disponível para consulta neste curso.'
            : 'Não foi possível confirmar a disponibilidade da prova final agora.';
      }).catch(() => {
        status.textContent = 'Não foi possível confirmar a disponibilidade da prova final agora.';
      });
    } catch (_) {
      status.textContent = 'Não foi possível confirmar a disponibilidade da prova final agora.';
    }
  }

  function renderAssessment(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    const headingEyebrow = el('p', 'eyebrow', 'EU+ VIDA · PROVA OFICIAL');
    const headingTitle = el('h1', '', 'Prova oficial do curso');
    const headingChallenge = el('p', '', course.final_assessment.challenge);
    const headingDeliverable = el('p', '', `Entregável: ${course.final_assessment.deliverable}`);
    heading.append(headingEyebrow, headingTitle, headingChallenge, headingDeliverable);
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap narrow');
    const panel = el('section', 'assessment-card');
    panel.append(el('p', 'eyebrow', 'PROVA OFICIAL'), el('h2', '', 'Avaliação oficial com correção pelo serviço EU+'), el('p', '', 'Esta avaliação oficial exige cadastro e sessão autenticada. Conteúdo, tentativa, pontuação e decisão vêm do backend; o exercício de estudo abaixo não cria aprovação.'));
    const status = el('p', 'status-line', 'Consultando disponibilidade da prova oficial…');
    status.setAttribute('role', 'status');
    const officialStatus = el('p', 'status-line', '');
    officialStatus.setAttribute('role', 'status');
    const saved = state.assessments[course.course_id] || {};
    const localTextField = textAreaField('Mini-prova local · evidência para estudo', saved.text || '', 'Este exercício fica no progresso local e não é enviado como tentativa oficial.', (value) => { ensureObject(state, 'assessments')[course.course_id] = { ...saved, text: value, completed: false }; persist(); }, `assessment-local-${course.course_id}`, MIN_ASSESSMENT_CHARS);
    const localJustificationField = textAreaField('Mini-prova local · justificativa', saved.justification || '', 'Este exercício fica no progresso local e não é enviado como tentativa oficial.', (value) => { ensureObject(state, 'assessments')[course.course_id] = { ...saved, justification: value, completed: false }; persist(); }, `assessment-local-justification-${course.course_id}`, EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS);
    const text = textAreaField('Tentativa oficial · evidência textual', '', 'Preencha esta tentativa depois de iniciar; ela é separada do exercício local.', () => {}, `assessment-official-${course.course_id}`, MIN_ASSESSMENT_CHARS);
    const justification = textAreaField('Tentativa oficial · justificativa', '', 'Preencha esta tentativa depois de iniciar; ela é separada do exercício local.', () => {}, `assessment-official-justification-${course.course_id}`, EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS);
    panel.append(localTextField, localJustificationField);
    panel.append(text, justification);
    const rubric = el('div', 'rubric');
    const questions = el('div', 'official-questions');
    let definition = null;
    let attemptToken = '';
    let attemptSessionToken = '';
    let submitted = false;
    let availabilityState = 'unknown';
    let localFinish;
    function authenticatedClient() {
      const client = window.EUPlusActiveCourseClient;
      if (!client || client.isEnabled !== true || !client.getSessionToken?.()) throw new Error('Cadastre-se e mantenha uma sessão autenticada para acessar a prova oficial.');
      return client;
    }
    function officialAssessmentPassed(result) {
      const finalAssessment = result && result.finalAssessment;
      return result && result.courseId === course.course_id
        && result.eligible === true
        && finalAssessment && finalAssessment.submitted === true
        && finalAssessment.complete === true
        && finalAssessment.passed === true
        && typeof finalAssessment.score === 'number'
        && Number.isFinite(finalAssessment.score)
        && finalAssessment.score >= EUPlusProgress.ASSESSMENT_PASS_PERCENT
        && finalAssessment.score <= 100;
    }
    function officialAnswersAreComplete() {
      if (!definition) return false;
      const answer = panel.querySelector(`#assessment-official-${course.course_id}`).value.trim();
      const justificationText = panel.querySelector(`#assessment-official-justification-${course.course_id}`).value.trim();
      const minTextChars = Math.max(MIN_ASSESSMENT_CHARS, Number(definition.minTextChars) || 0);
      const minJustificationChars = Math.max(EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS, Number(definition.minJustificationChars) || 0);
      if (!EUPlusProgress.hasMinimumText(answer, minTextChars) || !EUPlusProgress.hasMinimumText(justificationText, minJustificationChars)) return false;
      if (definition.mode === 'legacy_written') return rubric.querySelectorAll('input[type="checkbox"]').length === 3;
      if (definition.mode === 'executive') return Array.from(questions.querySelectorAll('fieldset')).every((field) => field.querySelector('input:checked'));
      return false;
    }
    function updateSubmitState() {
      if (!submit) return;
      let sessionIsValid = false;
      try {
        const client = authenticatedClient();
        sessionIsValid = Boolean(attemptToken && attemptSessionToken === client.getSessionToken());
      } catch (_) {}
      submit.disabled = submitted || !sessionIsValid || !officialAnswersAreComplete();
    }
    function setOfficialContent(result) {
      if (!result || result.available !== true || result.frontId !== 'vida' || result.courseId !== course.course_id || !result.mode) throw new Error('Conteúdo oficial ambíguo ou fora do curso solicitado.');
      definition = result;
      headingTitle.textContent = result.title || course.final_assessment.title;
      headingChallenge.textContent = result.challenge || 'Responda à prova oficial conforme as instruções do serviço.';
      headingDeliverable.textContent = result.deliverable ? `Entregável: ${result.deliverable}` : '';
      rubric.replaceChildren();
      questions.replaceChildren();
      if (result.mode === 'legacy_written') {
        (Array.isArray(result.rubric) ? result.rubric : []).forEach((criterion, index) => {
          const label = el('label', '');
          const input = document.createElement('input'); input.type = 'checkbox'; input.dataset.officialCriterion = String(index);
          label.append(input, el('span', '', typeof criterion === 'string' ? criterion : (criterion?.criterion || criterion?.description || `Critério ${index + 1}`)));
          rubric.appendChild(label);
        });
        panel.insertBefore(el('p', 'field-help', 'Marque os critérios apenas para preparar o envio. A correção oficial é feita pelo backend.'), rubric);
      } else if (result.mode === 'executive') {
        (Array.isArray(result.questions) ? result.questions : []).forEach((question, index) => {
          const block = el('fieldset', 'official-question'); block.append(el('legend', '', `${index + 1}. ${question.prompt}`));
          (Array.isArray(question.options) ? question.options : []).forEach((option) => { const label = el('label', 'quiz-option'); const input = document.createElement('input'); input.type = 'radio'; input.name = `official-${course.course_id}-${index}`; input.value = String(option.id); label.append(input, el('span', '', option.text)); block.appendChild(label); });
          questions.appendChild(block);
        });
        panel.insertBefore(el('p', 'field-help', 'Selecione uma alternativa para cada questão. A pontuação é calculada exclusivamente pelo backend.'), questions);
      } else throw new Error('Modo de prova oficial não reconhecido.');
      status.textContent = availabilityState === 'available'
        ? 'Conteúdo oficial carregado e disponibilidade confirmada. Inicie uma tentativa para habilitar o envio.'
        : 'Conteúdo recebido, mas a disponibilidade oficial não foi confirmada. A tentativa permanece bloqueada.';
      start.disabled = availabilityState !== 'available';
      updateSubmitState();
    }
    const start = actionButton('Iniciar tentativa oficial', 'button button-primary', () => {
      let client;
      try { client = authenticatedClient(); } catch (error) { officialStatus.textContent = error.message; return; }
      if (!definition) { officialStatus.textContent = 'Carregue e confirme o conteúdo oficial antes de iniciar.'; return; }
      start.disabled = true; officialStatus.textContent = 'Iniciando tentativa oficial…';
      Promise.resolve(client.startFinalAssessment(course.course_id)).then((result) => {
        if (!result || result.started !== true || typeof result.attemptToken !== 'string' || !result.attemptToken.trim() || result.mode !== definition.mode) throw new Error('Contrato de início da avaliação não confirmado.');
        attemptToken = result.attemptToken.trim(); attemptSessionToken = client.getSessionToken(); submitted = false; submit.hidden = false; start.hidden = true; updateSubmitState();
        officialStatus.textContent = 'Tentativa iniciada. O prazo informado pelo serviço é de 15 minutos; envie uma única vez antes da expiração.';
        if (result.questions) { definition = { ...definition, ...result }; setOfficialContent(definition); }
      }).catch((error) => { attemptToken = ''; attemptSessionToken = ''; start.disabled = false; officialStatus.textContent = error.message || 'Não foi possível iniciar a tentativa oficial.'; });
    });
    const submit = actionButton('Enviar tentativa oficial', 'button button-primary', () => {
      let client;
      try { client = authenticatedClient(); } catch (error) { officialStatus.textContent = error.message; return; }
      updateSubmitState();
      if (submit.disabled) { officialStatus.textContent = 'Inicie uma tentativa nesta sessão e preencha a entrega, a justificativa e os critérios exigidos antes de enviar.'; return; }
      const answer = panel.querySelector(`#assessment-official-${course.course_id}`).value.trim();
      const justificationText = panel.querySelector(`#assessment-official-justification-${course.course_id}`).value.trim();
      const data = { text: answer, justification: justificationText };
      if (definition.mode === 'legacy_written') data.rubricScores = Array.from(rubric.querySelectorAll('input[type="checkbox"]')).map((input) => input.checked);
      else data.answerOptionIndexes = Array.from(questions.querySelectorAll('fieldset')).map((field) => { const selected = field.querySelector('input:checked'); return selected ? Number(selected.value) : -1; });
      if (!officialAnswersAreComplete() || (definition.mode === 'executive' && data.answerOptionIndexes.some((value) => value < 0))) { officialStatus.textContent = 'Preencha a evidência, a justificativa e todas as respostas exigidas pelo conteúdo oficial.'; updateSubmitState(); return; }
      submit.disabled = true; officialStatus.textContent = 'Enviando uma única submissão ao serviço oficial…';
      Promise.resolve(client.submitFinalAssessment(attemptToken, data, course.course_id)).then((result) => {
        if (!result || result.submitted !== true || typeof result.passed !== 'boolean' || typeof result.score !== 'number' || !Number.isFinite(result.score) || result.score < 0 || result.score > 100 || (result.status && result.status !== 'server_side')) throw new Error('Resposta oficial ambígua: pontuação ou estado não confirmados.');
        submitted = true; attemptToken = ''; attemptSessionToken = '';
        officialStatus.textContent = result.passed && result.score >= 70 ? `Aprovada pelo backend: ${result.score}%.` : `Não aprovada pelo backend: ${result.score}%.`;
        submit.hidden = true; start.hidden = false; start.disabled = true;
        if (result.passed && result.score >= EUPlusProgress.ASSESSMENT_PASS_PERCENT && !panel.querySelector('.contribution-panel')) panel.appendChild(contributionInvitation());
      }).catch((error) => { officialStatus.textContent = error.message || 'Não foi possível enviar a tentativa oficial. Não repetiremos automaticamente.'; updateSubmitState(); });
    });
    start.disabled = true; submit.hidden = true;
    panel.append(rubric, questions, start, submit, status, officialStatus);
    const note = el('p', 'field-help', `Book, quizzes e exercício de estudo são opcionais e não substituem esta prova oficial. A regra oficial exige pelo menos ${EUPlusProgress.ASSESSMENT_PASS_PERCENT}% e decisão do serviço; a emissão depende do status oficial aprovado e de consentimento explícito.`);
    panel.appendChild(note);
    localFinish = actionButton('Registrar autoavaliação local', 'button button-secondary', () => {
      const localText = panel.querySelector(`#assessment-local-${course.course_id}`).value.trim();
      const localJustification = panel.querySelector(`#assessment-local-justification-${course.course_id}`).value.trim();
      if (!EUPlusProgress.hasMinimumText(localText, MIN_ASSESSMENT_CHARS) || !EUPlusProgress.hasMinimumText(localJustification, EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS)) { officialStatus.textContent = `A autoavaliação local exige entrega com pelo menos ${MIN_ASSESSMENT_CHARS} caracteres e justificativa com ${EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS}.`; return; }
      ensureObject(state, 'assessments')[course.course_id] = { ...ensureObject(state, 'assessments')[course.course_id], text: localText, justification: localJustification, completed: true, official: false };
      persist('Autoavaliação local registrada; isso não é correção nem aprovação oficial.');
      officialStatus.textContent = 'Exercício de estudo registrado localmente. Isso não é prova oficial, correção nem aprovação; a decisão oficial continua dependendo da tentativa enviada ao backend.';
    });
    panel.appendChild(localFinish);
    function updateLocalFinishState() {
      const localText = panel.querySelector(`#assessment-local-${course.course_id}`).value;
      const localJustification = panel.querySelector(`#assessment-local-justification-${course.course_id}`).value;
      localFinish.disabled = !EUPlusProgress.hasMinimumText(localText, MIN_ASSESSMENT_CHARS)
        || !EUPlusProgress.hasMinimumText(localJustification, EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS);
    }
    [text, justification].forEach((field) => field.querySelector('textarea')?.addEventListener('input', updateSubmitState));
    [localTextField, localJustificationField].forEach((field) => field.querySelector('textarea')?.addEventListener('input', updateLocalFinishState));
    rubric.addEventListener('change', updateSubmitState);
    questions.addEventListener('change', updateSubmitState);
    updateSubmitState();
    updateLocalFinishState();
    wrap.appendChild(panel); page.appendChild(wrap); setMain(page);
    try {
      const client = window.EUPlusActiveCourseClient;
      if (!client || client.isEnabled !== true || typeof client.getFinalAvailabilityReadOnly !== 'function') throw new Error('Serviço de disponibilidade oficial não conectado.');
      status.textContent = 'Consultando disponibilidade da prova oficial…';
      Promise.resolve(client.getFinalAvailabilityReadOnly(course.course_id)).then((availability) => {
        if (!availability || availability.available !== true) {
          availabilityState = availability && availability.available === false ? 'unavailable' : 'unknown';
          throw new Error(availabilityState === 'unavailable' ? 'A prova oficial não está disponível neste curso.' : 'Não foi possível confirmar a disponibilidade da prova oficial.');
        }
        availabilityState = 'available';
        if (!client.getSessionToken?.()) throw new Error('Disponibilidade confirmada. Cadastre-se ou entre para carregar o conteúdo e iniciar a prova oficial.');
        if (typeof client.getFinalAssessment !== 'function') throw new Error('Cliente sem rota de conteúdo oficial.');
        return client.getFinalAssessment(course.course_id);
      }).then(setOfficialContent).catch((error) => { availabilityState = availabilityState === 'unavailable' ? availabilityState : 'unknown'; status.textContent = error.message || 'Não foi possível confirmar a disponibilidade da prova oficial.'; start.disabled = true; updateSubmitState(); });
    } catch (error) { status.textContent = error.message; start.disabled = true; }
  }
  const CERTIFICATE_VALIDATION_URL = 'https://trilhas.eumaisempresa.com.br/vida/validar-certificado.html';
  const CERTIFICATE_LEGAL_FOOTER = 'Certificado emitido nos termos do art. 42 da Lei nº 9.394/1996 (LDB)';
  const CERTIFICATE_SIGNATURE = 'Bruno Vieira · Administrador · CRA-ES 28692 · registro em 22/09/2020';

  function buildCertificateModel(course, printedName, result) {
    const name = typeof printedName === 'string' ? printedName.trim() : '';
    const issuedAt = typeof result?.issuedAt === 'string' ? result.issuedAt.trim() : '';
    const code = typeof result?.verificationCode === 'string' ? result.verificationCode.trim() : '';
    const modules = Array.isArray(course?.modules) ? course.modules.map((module) => ({
      number: module?.number,
      title: typeof module?.title === 'string' ? module.title.trim() : '',
      description: typeof module?.outcome === 'string' ? module.outcome.trim() : '',
    })) : [];
    const validModules = modules.length > 0 && modules.every((module) => Number.isInteger(module.number) && module.title && module.description);
    if (!name || !course || typeof course.course_id !== 'string' || !course.course_id.trim() || typeof course.title !== 'string' || !course.title.trim() || typeof course.front !== 'undefined' && typeof course.front !== 'string' || !Number.isFinite(Number(course.estimated_workload_hours)) || Number(course.estimated_workload_hours) <= 0 || !issuedAt || !Number.isFinite(Date.parse(issuedAt)) || !code || !validModules) return null;
    return {
      front: 'EU+ Vida',
      name,
      course: course.title.trim(),
      track: 'Trilha EU+ Vida',
      hours: Number(course.estimated_workload_hours),
      date: issuedAt,
      modules,
      code,
      validationUrl: CERTIFICATE_VALIDATION_URL,
      signature: CERTIFICATE_SIGNATURE,
      legalFooter: CERTIFICATE_LEGAL_FOOTER,
      notice: 'Este certificado registra a conclusão da formação nesta trilha. Não é diploma, não confere grau acadêmico e não substitui habilitação profissional ou certificação regulada.',
    };
  }

  function certificateModelElement(model) {
    const paper = el('section', 'certificate-paper certificate-issued print-document');
    const watermark = el('div', 'certificate-watermark');
    watermark.setAttribute('aria-hidden', 'true');
    watermark.append(el('span', 'watermark-eu', 'EU'), el('span', 'watermark-plus', '+'));
    const logo = el('div', 'certificate-mark', 'EU+');
    logo.setAttribute('aria-label', 'Logo EU+');
    paper.append(watermark, logo, el('p', 'certificate-title', 'Certificado de Formação'), el('p', 'certificate-track', model.front), el('h2', 'certificate-name', model.name), el('p', 'certificate-course', model.course));
    const details = el('div', 'certificate-verification');
    [['Frente', model.front], ['Trilha', model.track], ['Carga horária estimada', `${model.hours} horas`], ['Data de emissão', model.date]].forEach(([label, value]) => { const item = document.createElement('div'); item.append(el('strong', '', label), el('br'), el('span', '', value)); details.appendChild(item); });
    paper.appendChild(details);
    const learning = el('section', 'learning-record certificate-learning');
    learning.append(el('h2', '', 'Registro de aprendizagem'), el('p', '', 'A formação percorreu os seguintes módulos e objetivos de aprendizagem:'));
    const list = el('div', 'learning-list');
    model.modules.forEach((module) => { const row = el('article', 'learning-row certificate-learning-item'); row.append(el('span', 'learning-number', String(module.number)), el('div', '', '')); row.lastElementChild.append(el('h3', '', module.title), el('p', '', module.description)); list.appendChild(row); });
    learning.appendChild(list);
    const note = el('p', 'certificate-footnote learning-note', model.notice); learning.appendChild(note);
    const verification = el('div', 'certificate-verification');
    const codeItem = document.createElement('div'); codeItem.append(el('strong', '', 'Código de validação'), el('br'), el('span', '', model.code));
    const linkItem = document.createElement('div'); const validation = el('a', '', model.validationUrl); validation.href = model.validationUrl; validation.target = '_blank'; validation.rel = 'noopener noreferrer'; linkItem.append(el('strong', '', 'Validação pública'), el('br'), validation); verification.append(codeItem, linkItem); learning.appendChild(verification);
    const signature = el('div', 'certificate-signature');
    const signatureImage = document.createElement('img'); signatureImage.className = 'signature-image'; signatureImage.src = 'assets/bruno-vieira-signature.png'; signatureImage.alt = 'Assinatura de Bruno Vieira'; signatureImage.onerror = () => signatureImage.remove();
    signature.append(signatureImage, el('strong', '', 'Bruno Vieira'), el('span', '', 'Administrador · CRA-ES 28692'), el('span', '', 'Registro em 22/09/2020')); learning.appendChild(signature);
    learning.append(el('p', 'certificate-legal', model.legalFooter), contributionInvitation());
    paper.appendChild(learning);
    return paper;
  }

  function renderCertificate(course) {
    const page = document.createElement('div');
    const wrap = el('div', 'certificate-wrap');
    const heading = el('div', 'no-print');
    heading.append(el('p', 'eyebrow', 'EU+ VIDA · RECONHECIMENTO'), el('h1', '', 'Registro de conclusão'), el('p', '', `A emissão depende exclusivamente do status oficial remoto da avaliação final de ${course.title}.`));
    const req = el('section', 'panel');
    req.append(el('h2', '', 'Status oficial'), el('p', 'status-line', 'O status do curso será consultado no serviço remoto quando a emissão estiver habilitada. A conclusão local nunca é usada como prova.'));
    const form = el('section', 'panel no-print');
    const label = el('label', 'field-label', 'Nome completo impresso');
    const input = el('input', 'text-input'); input.type = 'text'; input.id = `certificate-name-${course.course_id}`; input.autocomplete = 'name'; input.required = true; input.setAttribute('aria-required', 'true'); label.htmlFor = input.id;
    const issueConsentLabel = el('label', 'euplus-consent-check'); const issueConsent = document.createElement('input'); issueConsent.type = 'checkbox'; issueConsent.id = `certificate-consent-${course.course_id}`; issueConsent.checked = false;
    issueConsentLabel.append(issueConsent, el('span', '', 'Aceito expressamente os Termos do certificado e autorizo a emissão e o registro interno com meu nome, curso, data e status. Este aceite é obrigatório e não autoriza exibição pública.'));
    const publicConsentLabel = el('label', 'euplus-consent-check'); const publicConsent = document.createElement('input'); publicConsent.type = 'checkbox'; publicConsent.id = `certificate-public-consent-${course.course_id}`; publicConsent.checked = false;
    publicConsentLabel.append(publicConsent, el('span', '', 'Autorizo separadamente a exibição pública opcional, limitada ao meu primeiro nome e à data; começa desmarcada, não é requisito e pode ser revogada.'));
    const status = el('p', 'status-line'); status.setAttribute('role', 'status');
    const client = window.EUPlusActiveCourseClient; const certificateEnabled = window.EUPlusMF_CERTIFICATE_ENABLED === true;
    const officialAssessmentPassed = (result) => result && result.courseId === course.course_id && result.eligible === true && result.certificateConsent === true && result.finalAssessment && result.finalAssessment.submitted === true && result.finalAssessment.complete === true && result.finalAssessment.passed === true && typeof result.finalAssessment.score === 'number' && Number.isFinite(result.finalAssessment.score) && result.finalAssessment.score >= EUPlusProgress.ASSESSMENT_PASS_PERCENT && result.finalAssessment.score <= 100;
    let officialStatusPassed = false;
    let issueConsentConfirmed = false;
    let displayConsentConfirmed = false;
    const consentGenerations = { issue: 0, display: 0, status: 0 };
    const consentPending = { issue: false, display: false };
    const issueContext = { mode: accessMode, identity: accountIdentity, generation: credentialContextGeneration };
    const currentContext = () => acceptIssuedCredentials && issueContext.mode === accessMode && issueContext.generation === credentialContextGeneration && (issueContext.mode !== 'account' || (issueContext.identity && issueContext.identity === accountIdentity));
    const staleResponse = () => { const error = new Error('A resposta obsoleta foi ignorada porque a sessão ou escolha mudou.'); error.stale = true; return error; };
    let issuedPanel = null;
    const removeIssued = () => { if (issuedPanel) { issuedPanel.remove(); issuedPanel = null; } };
    const updateIssueButtonState = () => {
      if (typeof issue === 'undefined') return;
      issue.disabled = !issuedPanel && (!certificateEnabled || !officialStatusPassed || input.value.trim().split(/\s+/).filter(Boolean).length < 2 || !issueConsent.checked || !issueConsentConfirmed || consentPending.issue || (publicConsent.checked && (!displayConsentConfirmed || consentPending.display)));
    };
    issueConsent.addEventListener('change', () => {
      const generation = ++consentGenerations.issue;
      issueConsentConfirmed = false;
      consentPending.issue = true;
      removeIssued();
      issue.textContent = 'Solicitar certificado';
      updateIssueButtonState();
      if (issueConsent.checked) {
        if (!certificateEnabled || !client || typeof client.setCertificateConsent !== 'function') { consentPending.issue = false; issueConsent.checked = false; status.textContent = 'A emissão permanece bloqueada enquanto a flag de certificados estiver desligada; nenhuma chamada foi feita.'; updateIssueButtonState(); return; }
        Promise.resolve(client.setCertificateConsent(true)).then((saved) => {
          if (generation !== consentGenerations.issue || !currentContext()) throw staleResponse();
          if (!saved || saved.saved !== true || saved.certificateConsent !== true || saved.certificateIssueConsent !== true) throw new Error('Consentimento de emissão não confirmado pelo servidor.');
          issueConsentConfirmed = true; consentPending.issue = false; updateIssueButtonState();
        }).catch((error) => { if (error && error.stale) return; if (generation !== consentGenerations.issue) return; consentPending.issue = false; issueConsentConfirmed = false; issueConsent.checked = false; updateIssueButtonState(); status.textContent = error.message || 'Consentimento de emissão não salvo.'; });
      } else {
        if (!certificateEnabled || !client || typeof client.setCertificateConsent !== 'function') { consentPending.issue = false; issueConsent.checked = true; status.textContent = 'A revogação do aceite de emissão não foi confirmada pelo servidor.'; updateIssueButtonState(); return; }
        Promise.resolve(client.setCertificateConsent(false)).then((saved) => {
          if (generation !== consentGenerations.issue || !currentContext()) throw staleResponse();
          if (!saved || saved.saved !== true || saved.certificateConsent !== false || saved.certificateIssueConsent !== false) throw new Error('Revogação do aceite de emissão não confirmada pelo servidor.');
          issueConsentConfirmed = false; consentPending.issue = false; updateIssueButtonState();
        }).catch((error) => { if (error && error.stale) return; if (generation !== consentGenerations.issue) return; consentPending.issue = false; issueConsentConfirmed = true; issueConsent.checked = true; updateIssueButtonState(); status.textContent = error.message || 'Revogação do aceite de emissão não confirmada.'; });
      }
    });
    publicConsent.addEventListener('change', () => {
      const generation = ++consentGenerations.display;
      displayConsentConfirmed = false;
      consentPending.display = true;
      if (!publicConsent.checked) {
        if (!certificateEnabled || !client || typeof client.setCertificateDisplayConsent !== 'function') { consentPending.display = false; publicConsent.checked = true; status.textContent = 'Revogação de exibição não confirmada pelo servidor.'; updateIssueButtonState(); return; }
        if (certificateEnabled && client && typeof client.setCertificateDisplayConsent === 'function') Promise.resolve(client.setCertificateDisplayConsent(false)).then((saved) => {
          if (generation !== consentGenerations.display || !currentContext()) throw staleResponse();
          if (!saved || saved.saved !== true || saved.certificateDisplayConsent !== false || !Array.isArray(saved.revocationTokens)) throw new Error('Revogação de exibição não confirmada pelo servidor.');
          consentPending.display = false; displayConsentConfirmed = false; updateIssueButtonState();
        }).catch((error) => { if (error && error.stale) return; if (generation !== consentGenerations.display) return; consentPending.display = false; publicConsent.checked = true; displayConsentConfirmed = true; updateIssueButtonState(); status.textContent = error.message || 'Revogação de exibição não confirmada.'; });
        return;
      }
      if (!certificateEnabled || !client || typeof client.setCertificateDisplayConsent !== 'function') { consentPending.display = false; publicConsent.checked = false; status.textContent = 'A exibição pública permanece bloqueada enquanto a flag de certificados estiver desligada; nenhuma chamada foi feita.'; updateIssueButtonState(); return; }
      Promise.resolve(client.setCertificateDisplayConsent(true)).then((saved) => {
        if (generation !== consentGenerations.display || !currentContext()) throw staleResponse();
        if (!saved || saved.saved !== true || saved.certificateDisplayConsent !== true || !Array.isArray(saved.revocationTokens)) throw new Error('Consentimento de exibição não confirmado pelo servidor.');
        consentPending.display = false; displayConsentConfirmed = true; updateIssueButtonState();
      }).catch((error) => { if (error && error.stale) return; if (generation !== consentGenerations.display) return; consentPending.display = false; displayConsentConfirmed = false; publicConsent.checked = false; updateIssueButtonState(); status.textContent = error.message || 'Consentimento de exibição não salvo.'; });
    });
    const loadStatus = (isCurrent) => {
      if (!certificateEnabled || !client || client.isEnabled !== true || typeof client.getCourseCertificationStatus !== 'function') return Promise.reject(new Error('Status oficial indisponível; emissão bloqueada.'));
      const generation = ++consentGenerations.status;
      const current = () => generation === consentGenerations.status && currentContext() && (!isCurrent || isCurrent() !== false);
      return Promise.resolve(client.getCourseCertificationStatus(course.course_id)).then((result) => { if (!current()) throw staleResponse(); if (!result || result.courseId !== course.course_id) throw new Error('Status oficial para o curso solicitado não foi confirmado.'); officialStatusPassed = officialAssessmentPassed(result); updateIssueButtonState(); if (officialAssessmentPassed(result)) req.querySelector('.status-line').textContent = `Avaliação oficial aprovada: ${Number(result.finalAssessment.score)}%.`; else req.querySelector('.status-line').textContent = 'Avaliação oficial incompleta ou não aprovada.'; return result; }).catch((error) => { if (error && error.stale) throw error; if (current()) { officialStatusPassed = false; updateIssueButtonState(); } throw error; });
    };
    input.addEventListener('input', updateIssueButtonState);
    const issue = actionButton('Solicitar certificado', 'button button-primary', () => {
      if (issuedPanel) { window['print'](); return; }
      if (!issueConsent.checked) { status.textContent = 'Aceite expressamente os Termos do certificado para solicitar a emissão.'; return; }
      if (input.value.trim().split(/\s+/).filter(Boolean).length < 2) { status.textContent = 'Informe o nome completo.'; input.focus(); return; }
      if (!certificateEnabled) { status.textContent = 'A emissão permanece bloqueada enquanto a flag de certificados estiver desligada; nenhuma chamada foi feita.'; return; }
      if (!client || typeof client.setCertificateConsent !== 'function' || (publicConsent.checked && typeof client.setCertificateDisplayConsent !== 'function') || typeof client.issueCourseCertificate !== 'function') { status.textContent = 'Contrato oficial incompleto; emissão bloqueada.'; return; }
      const issueGeneration = consentGenerations.issue;
      const displayGeneration = consentGenerations.display;
      const isCurrentIssueContext = () => currentContext()
        && issueGeneration === consentGenerations.issue
        && displayGeneration === consentGenerations.display
        && issueConsent.checked === true
        && issueConsentConfirmed === true
        && consentPending.issue === false
        && (!publicConsent.checked || (displayConsentConfirmed === true && consentPending.display === false));
      if (!isCurrentIssueContext()) { status.textContent = 'Sessão da conta não confirmada; emissão bloqueada.'; return; }
      const requireCurrentIssueContext = (value) => { if (!isCurrentIssueContext()) { const stale = new Error('A sessão mudou antes da confirmação da emissão.'); stale.stale = true; throw stale; } return value; };
      issue.disabled = true; status.textContent = 'Persistindo consentimentos e consultando status oficial…';
      Promise.resolve().then(() => { requireCurrentIssueContext(); return loadStatus(requireCurrentIssueContext); }).then((remote) => {
        requireCurrentIssueContext();
        if (!officialAssessmentPassed(remote)) throw new Error('Status oficial não atende aos requisitos de emissão.');
        if (!buildCertificateModel(course, input.value, { issuedAt: new Date().toISOString(), verificationCode: 'pending' })) throw new Error('Dados insuficientes para montar o Certificado de Formação; emissão bloqueada antes da RPC.');
        return client.issueCourseCertificate(course.course_id, input.value.trim(), true);
      }).then((result) => {
        requireCurrentIssueContext();
        const allowedKeys = new Set(['issued', 'replayed', 'printedName', 'verificationCode', 'issuedAt', 'displayRevocationToken', 'operationalLink']);
        const displayToken = result && result.displayRevocationToken;
        const validDisplayToken = displayToken === undefined || displayToken === null || (typeof displayToken === 'string' && (!displayToken.trim() || /^[a-f0-9]{64}$/i.test(displayToken.trim())));
        if (!result || typeof result !== 'object' || Array.isArray(result) || Object.keys(result).some((key) => !allowedKeys.has(key)) || result.issued !== true || (result.replayed !== undefined && typeof result.replayed !== 'boolean') || (result.operationalLink !== undefined && typeof result.operationalLink !== 'string') || typeof result.verificationCode !== 'string' || !result.verificationCode.trim() || typeof result.issuedAt !== 'string' || !result.issuedAt.trim() || !Number.isFinite(Date.parse(result.issuedAt)) || typeof result.printedName !== 'string' || !result.printedName.trim() || !validDisplayToken) throw new Error('Resposta de emissão incompleta; nada será exibido como emitido.');
        let delivered = false;
        if (displayToken && issueContext.mode === 'account' && issueContext.identity) {
          const delivery = { ...result, accountIdentity: issueContext.identity, credentialContextGeneration: issueContext.generation };
          if (typeof window.EUPlusCertificateDelivery?.receiveIssueResult !== 'function' || window.EUPlusCertificateDelivery.receiveIssueResult(delivery) !== true) throw new Error('A entrega privada da credencial não foi confirmada; nada será exibido como emitido.');
          delivered = true;
        }
        requireCurrentIssueContext();
        const model = buildCertificateModel(course, result.printedName, result);
        if (!model) throw new Error('Dados insuficientes para montar o Certificado de Formação; nada será exibido como emitido.');
        const targetWrap = delivered ? document.querySelector('.certificate-wrap') : wrap;
        const targetNav = targetWrap && targetWrap.querySelector('.actions-row');
        const targetStatus = targetWrap && targetWrap.querySelector('.panel.no-print [role="status"]');
        issuedPanel = certificateModelElement(model); if (targetWrap && targetNav) targetWrap.insertBefore(issuedPanel, targetNav); if (targetStatus) targetStatus.textContent = 'Certificado de Formação emitido pelo serviço oficial.';
      }).catch((error) => { if (!error || error.stale !== true) status.textContent = error.message || 'Emissão bloqueada.'; }).finally(() => { updateIssueButtonState(); });
    });
    issue.disabled = true;
    form.append(label, input, issueConsentLabel, publicConsentLabel, el('p', 'field-help', 'A emissão exige consentimento separado e confirmado no servidor. A exibição pública é opcional, começa desmarcada e não é requisito. Nenhuma escolha é persistida localmente ou tratada como sucesso. nenhum certificado, código, registro permanente ou dado público será criado sem confirmação remota. Books, quizzes e atividades permanecem abertos e opcionais; não são exigidos para o certificado. Nenhum progresso ou conclusão local substitui o status oficial.'), issue, status);
    if (!certificateEnabled) {
      const disabledNotice = el('p', 'empty-note certificate-disabled-notice', 'Emissão indisponível: o serviço de certificação não está conectado. Nenhum certificado será simulado; Books, quizzes e exercícios de estudo continuam opcionais. A prova oficial, persistência independente dos consentimentos nem status de certificação são confirmados enquanto o serviço permanecer desligado.');
      disabledNotice.setAttribute('role', 'status');
      req.appendChild(disabledNotice);
    }
    const nav = el('div', 'actions-row no-print'); nav.append(link('Voltar ao curso', `#curso/${course.course_id}`), link('Voltar à trilha de formação', '#trilha'));
    wrap.append(heading, req, form, privateCredentialPanel(), nav); page.appendChild(wrap); setMain(page);
    if (certificateEnabled) loadStatus().then(() => { status.textContent = 'Status oficial consultado; revise os consentimentos antes de solicitar.'; }).catch((error) => { status.textContent = error.message; });
  }

  function renderVolume() {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', 'EU+ VIDA · VOLUME FINAL'), el('h1', '', 'Meu volume de Vida'), el('p', '', 'Os dez Books reunidos em um volume. As respostas vêm dos registros de cada curso; acrescente uma síntese final para registrar aprendizados, escolhas e próximos passos da sua vida cotidiana.'));
    const actions = el('div', 'heading-actions no-print');
    actions.append(actionButton('Imprimir / salvar volume em PDF', 'button button-primary', () => window.print()), link('Voltar à trilha de formação', '#trilha'));
    heading.appendChild(actions);
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap');
    const cover = el('section', 'book-cover print-document');
    cover.append(el('p', 'eyebrow', 'EU+ VIDA'), el('h2', '', 'Volume da jornada'), el('p', '', 'Um registro pessoal de perguntas, práticas, decisões e aprendizados reunidos ao longo dos dez cursos.'));
    const grid = el('div', 'book-cover-grid');
    grid.append(profileField('Nome (opcional)', 'name', 'Como gostaria de identificar seu volume'), profileField('Contexto / áreas da vida (opcional)', 'context', 'Como identificar este volume'));
    cover.appendChild(grid);
    wrap.appendChild(cover);
    courses.forEach((course, index) => {
      const chapter = el('section', 'volume-chapter print-document');
      chapter.append(el('p', 'eyebrow', `CURSO ${String(index + 1).padStart(2, '0')}`), el('h2', '', course.title), el('p', '', course.summary));
      course.modules.forEach((module) => {
        const entry = el('div', 'book-module');
        entry.append(el('h3', '', `M${module.number} · ${module.title}`), el('p', 'book-prompt', module.book_prompt), el('p', '', bookValue(course.course_id, module.number) || 'Resposta ainda não registrada.'));
        chapter.appendChild(entry);
      });
      const synthesisLabel = el('label', 'field-label', 'Síntese deste curso');
      const synthesisArea = el('textarea', 'text-area');
      synthesisArea.id = `synthesis-${course.course_id}`;
      synthesisArea.value = state.journey[course.course_id] || '';
      synthesisLabel.htmlFor = synthesisArea.id;
      synthesisArea.addEventListener('input', () => { state.journey[course.course_id] = synthesisArea.value; persist(); });
      chapter.append(synthesisLabel, synthesisArea);
      wrap.appendChild(chapter);
    });
    const final = el('section', 'volume-chapter print-document');
    final.append(el('p', 'eyebrow', 'SÍNTESE DA JORNADA'), el('h2', '', 'O que vou levar para os próximos 90 dias?'));
    const prompts = [
      ['O que importa na minha vida cotidiana', 'journeyIdea'],
      ['As evidências mais importantes que reuni', 'journeyEvidence'],
      ['O que mudou na minha rotina — e por quê', 'journeyLearning'],
      ['Três próximos passos, com datas ou sinais de conclusão', 'journeyNext']
    ];
    prompts.forEach(([label, key]) => final.appendChild(textAreaField(label, state.journey[key] || '', 'Escreva sua síntese.', (value) => { state.journey[key] = value; persist(); }, `journey-${key}`)));
    wrap.appendChild(final);
    page.appendChild(wrap);
    setMain(page);
  }

  function render() {
  // Acesso e cadastro é uma âncora da página, não uma rota de curso.
  // Preserve a home enquanto o navegador rola até o painel, sem 404.
  if (['#euplus-sync-root', '#acesso'].includes(location.hash)) {
    if (courses.length) renderHome();
    return;
  }

    if (!courses.length) {
      const page = el('section', 'loading-panel');
      page.append(el('p', 'eyebrow', 'EU+'), el('h1', '', 'Preparando sua trilha'), el('p', '', 'Os cursos e materiais estão sendo carregados.'));
      setMain(page);
      return;
    }
    document.querySelectorAll('[data-nav]').forEach((item) => {
      const current = item.dataset.nav === (location.hash.startsWith('#volume') ? 'volume' : 'trilha');
      if (current) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    });
    const parts = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    if (parts[0] === 'volume') { renderVolume(); return; }
    if (parts[0] === 'curso' && parts[1]) {
      const course = courseById(parts[1]);
      if (!course) { renderHome(); return; }
      if (parts[2] === 'modulo' && parts[3]) {
        const module = course.modules.find((item) => item.number === Number(parts[3]));
        if (module) { renderModule(course, module); return; }
      }
      renderCourse(course);
      return;
    }
    if (parts[0] === 'book' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderBook(course); return; }
    }
    if (parts[0] === 'prova' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderAssessment(course); return; }
    }
    if (parts[0] === 'certificado' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderCertificate(course); return; }
    }
    renderHome();
  }

  const exportButton = document.getElementById('export-backup');
  const clearButton = document.getElementById('clear-data');
  function clearLearningState(reason) {
    state = emptyState();
    privateRevocationCredentials = [];
    acceptIssuedCredentials = false;
    if (reason) saveStatus.textContent = reason;
    render();
    dispatchLearningChange('identity-clear', true);
    return true;
  }
  function updateAccountControls() {
    exportButton.hidden = accessMode !== 'account';
    clearButton.hidden = accessMode !== 'account';
    saveStatus.textContent = accessMode === 'account' ? bookPersistenceMessage() : 'Seu progresso ainda não está sendo salvo na sua conta. Se fechar ou recarregar esta página, as respostas podem se perder.';
  }
  exportButton.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), app: 'EU+ Vida', state: getLearningState() }, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'euplus-vida-meu-progresso.json';
    a.click();
    URL.revokeObjectURL(url);
    saveStatus.textContent = 'Cópia do progresso baixada para este dispositivo.';
  });
  clearButton.addEventListener('click', () => {
    if (!window.confirm('Apagar o andamento desta sessão? Isso não apaga os dados da sua conta EU+ nem cópias legadas deste navegador.')) return;
    state = emptyState();
    saveStatus.textContent = 'A cópia local foi apagada; o progresso da conta permanece.';
    render();
    dispatchLearningChange('clear-data', true);
  });
  window.addEventListener('beforeprint', () => {
    document.querySelectorAll('#app textarea, #app input[type="text"]').forEach((field) => {
      const mirror = el('div', 'print-value', field.value || ' ');
      field.insertAdjacentElement('afterend', mirror);
      field.classList.add('print-value-source');
    });
  });
  window.addEventListener('afterprint', () => {
    document.querySelectorAll('.print-value').forEach((element) => element.remove());
    document.querySelectorAll('.print-value-source').forEach((field) => field.classList.remove('print-value-source'));
  });
  window.addEventListener('hashchange', () => {
    if (saveStatus.textContent.includes('Teste aprovado')) saveStatus.textContent = accessMode === 'account' ? bookPersistenceMessage() : 'Seu progresso ainda não está sendo salvo na sua conta. Se fechar ou recarregar esta página, as respostas podem se perder.';
    pendingRouteFocusHash = location.hash;
    render();
  });
  let curriculumLoading = false;
  let curriculumLoaded = false;
  function syncCourseList() {
    return courses.map((course) => ({
      course_id: course.course_id,
      modules: (Array.isArray(course.modules) ? course.modules : []).map((module) => ({ number: module.number, leadership_profile_tool: module.leadership_profile_tool === true })),
      final_assessment: { rubric: Array.isArray(course.final_assessment && course.final_assessment.rubric) ? course.final_assessment.rubric.map(() => true) : [] }
    }));
  }
  function normalizeLegacyState(legacy) {
    return EUPlusProgress.migrateQuizState(legacy, QUIZ_REORDER);
  }
  window.EUPlusCertificateDelivery = Object.freeze({ receiveIssueResult: receiveIssuedCertificate });
  window.EUPlusFrontStagingBridge = {
    getCourses: function () { return syncCourseList(); },
    getProgress: function (course) { return window.EUPlusCourseSyncProgress.deriveCourseMarkers(course, state, 'vida'); },
    getLearningState: getLearningState,
    clearLearningState: clearLearningState,
    replaceLearningState: replaceLearningState,
    getMode: function () { return accessMode; },
    normalizeLegacy: normalizeLegacyState
  };
  function loadCurriculum() {
    if (curriculumLoading) return;
    if (curriculumLoaded) { render(); return; }
    curriculumLoading = true;
    fetch('./data/cursos.json')
      .then((response) => { if (!response.ok) throw new Error('Não foi possível carregar o manifesto dos cursos.'); return response.json(); })
      .then(async (manifest) => {
        if (!Array.isArray(manifest) || manifest.length !== 10) throw new Error('A trilha precisa conter os 10 cursos previstos.');
        courses = await Promise.all(manifest.map(async (course) => {
          if (!Array.isArray(course.module_files) || course.module_files.length !== 7) throw new Error(`${course.course_id} precisa apontar para os sete arquivos de módulo.`);
          const modules = await Promise.all(course.module_files.map(async (file, index) => {
            const response = await fetch(`./data/${file}`);
            if (!response.ok) throw new Error(`Não foi possível carregar ${course.course_id}, módulo ${index + 1}.`);
            const module = await response.json();
            if (module.number !== index + 1) throw new Error(`A ordem dos arquivos de ${course.course_id} está inconsistente.`);
            return module;
          }));
          return { ...course, modules };
        }));
        curriculumLoaded = true;
        curriculumLoading = false;
        render();
      })
      .catch((error) => {
        curriculumLoading = false;
        const panel = el('section', 'loading-panel');
        panel.append(el('p', 'eyebrow', 'EU+ VIDA'), el('h1', '', 'Não foi possível abrir os cursos'), el('p', '', `${error.message} Se você abriu o arquivo diretamente, inicie um servidor local conforme as instruções do README.`), link('Recarregar', '#trilha'));
        setMain(panel);
      });
  }
  window.addEventListener('euplus:access-mode-changed', (event) => {
    const detail = event.detail || {};
    if (detail.frontId && detail.frontId !== 'vida') return;
    credentialContextGeneration += 1;
    const nextMode = detail.mode === 'account' ? 'account' : 'temporary';
    const nextIdentity = typeof detail.identityKey === 'string' ? detail.identityKey : '';
    if (accessMode === 'account' && nextMode !== 'account') {
      clearLearningState('A sessão da conta foi encerrada; o estado local foi limpo.');
      accountIdentity = null;
      syncStatus = 'unconfirmed';
    } else if (nextMode === 'account' && accountIdentity && nextIdentity && accountIdentity !== nextIdentity) {
      clearLearningState('A conta ativa mudou; o estado anterior foi removido.');
      syncStatus = 'unconfirmed';
    }
    if (nextMode === 'account') { accountIdentity = nextIdentity || accountIdentity; syncStatus = detail.saveProgressConsent === true ? 'pending' : 'unconfirmed'; acceptIssuedCredentials = true; }
    accessMode = nextMode;
    updateAccountControls();
    // clearLearningState() may render while the previous mode is still active.
    // Render again after committing the new mode so logout/expiration cannot leave
    // a previously visible Book (or any other learning screen) in the main area.
    render();
    if (accessMode === 'account' && detail.isNewAccount === true) saveStatus.textContent = bookPersistenceMessage();
    if (accessMode === 'temporary') saveStatus.textContent = 'Seu progresso ainda não está sendo salvo na sua conta. Se fechar ou recarregar esta página, as respostas podem se perder.';
    loadCurriculum();
  });
  window.addEventListener('euplus:account-consent-changed', (event) => {
    const detail = event.detail || {};
    if (detail.frontId && detail.frontId !== 'vida') return;
    if (accessMode !== 'account' || (detail.identityKey && accountIdentity && detail.identityKey !== accountIdentity)) return;
    syncStatus = detail.saveProgressConsent === true ? 'pending' : 'unconfirmed';
    updateAccountControls();
  });
  window.addEventListener('euplus:sync-status-changed', (event) => {
    const detail = event.detail || {};
    if (accessMode !== 'account') return;
    if (detail.status === 'confirmed') syncStatus = 'confirmed';
    else if (detail.status === 'pending') syncStatus = 'pending';
    else if (detail.status === 'error') syncStatus = 'error';
    saveStatus.textContent = bookPersistenceMessage();
    if (location.hash.startsWith('#book/')) render();
  });
  updateAccountControls();
  render();
  loadCurriculum();
  window.dispatchEvent(new CustomEvent('euplus:front-ready'));
})();
