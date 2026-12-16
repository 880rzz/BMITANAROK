(() => {
  'use strict';
  const lang = document.documentElement.lang.split('-')[0];
  const localized = lang !== 'hu';
  const text = ({
    hu: {menu:'Menü', find:'Keresés szakterület szerint', intro:'Válassz a hat terület közül. Egy tanár akkor jelenik meg, ha az adott területhez programja kapcsolódik.', empty:'Ehhez a területhez jelenleg nincs közzétett programkapcsolat.', pending:'Programkapcsolatok betöltése…', error:'A kereső most nem tölthető be. A tanári névjegyzék továbbra is használható.', details:'Tanári profil', leader:'Foglalkozásvezető', when:'Időpont', where:'Helyszín', programSource:'Az aktuális programoldalon', linked:'Kapcsolódó programok', areas:['Nyelv és kommunikáció','Alkotás és művészet','Mozgás és fejlesztés','Logika és digitális készségek','Jóllét és önismeret','Hagyomány és közösség']},
    de: {menu:'Menü', find:'Nach Fachgebiet suchen', intro:'Wählen Sie eines der sechs Fachgebiete. Angezeigt werden Lehrkräfte mit Programmen im jeweiligen Bereich.', empty:'Für diesen Bereich sind derzeit keine Programmverknüpfungen veröffentlicht.', pending:'Programme werden geladen…', error:'Die Suche ist derzeit nicht verfügbar. Das Lehrkräfteverzeichnis bleibt geöffnet.', details:'Lehrkraftprofil', leader:'Kursleitung', when:'Zeit', where:'Ort', programSource:'Siehe Programmseite', linked:'Zugehörige Programme', areas:['Sprache und Kommunikation','Kunst und Gestaltung','Bewegung und Förderung','Logik und digitale Kompetenzen','Wohlbefinden und Selbsterfahrung','Tradition und Gemeinschaft']},
    en: {menu:'Menu', find:'Find by area', intro:'Choose one of six areas. The results show teachers with a linked program in that area.', empty:'No program links have been published for this area yet.', pending:'Loading programs…', error:'Search is temporarily unavailable. The teacher directory is still available.', details:'Teacher profile', leader:'Program leader', when:'Time', where:'Location', programSource:'See current program page', linked:'Related programs', areas:['Language and communication','Arts and creativity','Movement and development','Logic and digital skills','Wellbeing and self-awareness','Tradition and community']}
  })[lang] || {};
  const root = document.querySelector('main');
  if (!root || !text.menu) return;
  const ids = ['nyelv','alkotas','mozgas','logika','jollet','hagyomany'];
  const controls = new Map();
  const bySlug = new Map();
  let directory = null;
  let finder = null;

  function el(tag, cls, label) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (label) node.textContent = label;
    return node;
  }
  function button(label, cls) {
    const node = el('button', cls, label);
    node.type = 'button';
    return node;
  }
  function safeLink(value) {
    try { const u = new URL(value); return u.protocol === 'https:' ? u.href : null; }
    catch { return null; }
  }
  function link(label, url, cls, external = false) {
    const a = el('a', cls, label);
    a.href = url;
    if (external) { a.target = '_blank'; a.rel = 'noopener external'; }
    return a;
  }
  function appendDisclosure(heading, panel, open = false) {
    const ctl = button('', 'disclosure-button');
    const words = el('span', 'disclosure-label');
    while (heading.firstChild) words.append(heading.firstChild);
    const icon = el('span','disclosure-icon');
    icon.setAttribute('aria-hidden','true');
    ctl.append(words,icon);
    ctl.setAttribute('aria-controls',panel.id);
    heading.append(ctl);
    panel.classList.add('disclosure-panel');
    const state = {
      ctl, panel,
      set(value) {
        if (!value && panel.contains(document.activeElement)) ctl.focus({preventScroll:true});
        ctl.setAttribute('aria-expanded',String(value));
        panel.hidden = !value;
      }
    };
    state.set(open);
    ctl.addEventListener('click',() => state.set(panel.hidden));
    return state;
  }
  function setupNavigation() {
    const head = document.querySelector('.head');
    const nav = document.getElementById('site-nav');
    if (!head || !nav) return;
    const ctl = button('', 'menu-toggle');
    ctl.setAttribute('aria-label',text.menu);
    ctl.setAttribute('aria-controls',nav.id);
    ctl.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    head.querySelector('.lang-switcher').after(ctl);
    const narrow = matchMedia('(max-width:1080px)');
    const languages = head.querySelector('.lang-switcher');
    function update(open = false) {
      if (narrow.matches && ctl.nextElementSibling !== nav) ctl.after(nav);
      if (!narrow.matches && nav.nextElementSibling !== languages) languages.before(nav);
      ctl.hidden = !narrow.matches;
      nav.hidden = narrow.matches && !open;
      ctl.setAttribute('aria-expanded',String(narrow.matches && open));
    }
    head.classList.add('nav-ready');
    update();
    narrow.addEventListener('change',() => {
      if (narrow.matches && nav.contains(document.activeElement)) ctl.focus();
      update();
    });
    ctl.addEventListener('click',() => update(nav.hidden));
    nav.addEventListener('click', event => {
      if (narrow.matches && event.target.closest('a')) {
        update();
        if (document.activeElement === document.body || nav.contains(document.activeElement)) ctl.focus({preventScroll:true});
      }
    });
    document.addEventListener('keydown',event => {
      if (event.key === 'Escape' && narrow.matches && !nav.hidden) {
        update();
        ctl.focus({preventScroll:true});
      }
    });
    document.addEventListener('click',event => {
      if (narrow.matches && !nav.hidden && !head.contains(event.target)) update();
    });
    const setOffset = () => document.documentElement.style.setProperty('--header-offset',head.getBoundingClientRect().height + 14 + 'px');
    setOffset();
    if ('ResizeObserver' in window) new ResizeObserver(setOffset).observe(head);
  }
  function setupTeacherIndexAccordion() {
    const sec = document.querySelector('.index');
    if (!sec) return;
    const wrap = sec.querySelector('.wrap'), heading = wrap.querySelector(':scope > h2'), grid = wrap.querySelector(':scope > .teacher-grid');
    if (!heading || !grid) return;
    const panel = el('div');
    panel.id = 'teacher-directory-panel';
    grid.before(panel);
    while (panel.nextSibling) panel.append(panel.nextSibling);
    directory = appendDisclosure(heading,panel);
  }
  function setupProfileAccordions() {
    for (const profile of document.querySelectorAll('article.profile,article.localized-profile')) {
      const head = profile.querySelector(':scope > .profile-head');
      const title = head?.querySelector('.profile-title'), heading = title?.querySelector('h2');
      if (!heading || !profile.id) continue;
      const panel = el('div','profile-panel');
      panel.id = profile.id+'-panel';
      head.after(panel);
      while (panel.nextSibling) panel.append(panel.nextSibling);
      title.querySelectorAll('.program-links').forEach(section => panel.prepend(section));
      const control = appendDisclosure(heading,panel);
      controls.set(profile.id,control);
      const slug = localized ? profile.id.replace(/-details$/,'') : profile.id;
      const card = localized ? document.getElementById(slug) : [...document.querySelectorAll('.teacher-card')].find(a => a.getAttribute('href') === '#'+slug);
      const name = heading.textContent.trim();
      bySlug.set(slug,{name,href:'#'+profile.id,panel, card});
      const iconApi = window.BMI_AREA_ICONS;
      const explicit = (card?.getAttribute('data-areas') || '').split(',').filter(Boolean);
      if (iconApi && !localized) iconApi.decorate(title,explicit.length ? explicit : iconApi.infer((card?.textContent || '')+' '+(title.querySelector('.role')?.textContent || '')));
    }
  }
  function getHash() {
    try { return decodeURIComponent(location.hash.slice(1)); }
    catch { return ''; }
  }
  function applyAnchor(scroll = true, focus = false) {
    const id = getHash();
    if (!id) return;
    const target = document.getElementById(id);
    const profile = target?.closest('article.profile,article.localized-profile');
    const control = profile && controls.get(profile.id);
    if (control) {
      control.set(true);
      if (focus) control.ctl.focus({preventScroll:true});
      if (scroll) (target || profile).scrollIntoView({block:'start'});
    } else if (target?.closest('.index')) {
      directory?.set(true);
      if (scroll) target.scrollIntoView({block:'start'});
    } else if (id === 'terulet-kereso') {
      finder?.set(true);
      if (scroll) target?.scrollIntoView({block:'start'});
    }
  }
  function setupAnchors() {
    applyAnchor();
    window.addEventListener('hashchange',() => applyAnchor());
    document.addEventListener('click',event => {
      const anchor = event.target.closest('a[href^="#"]');
      if (!anchor || event.defaultPrevented) return;
      const raw = anchor.getAttribute('href');
      if (!raw || raw.length < 2) return;
      let id;
      try { id = decodeURIComponent(raw.slice(1)); } catch { return; }
      const target = document.getElementById(id);
      if (!target) return;
      const profile = target.closest('article.profile,article.localized-profile');
      if (profile) {
        controls.get(profile.id)?.set(true);
        requestAnimationFrame(() => { if (getHash() === id) applyAnchor(true,true); });
      } else if (target.closest('.index')) directory?.set(true);
      else if (id === 'terulet-kereso') finder?.set(true);
    });
    document.querySelector('.lang-switcher')?.addEventListener('click',event => {
      const anchor = event.target.closest('a[lang]');
      const id = getHash();
      if (!anchor || !id) return;
      const suffix = id.replace(/-details$/,'');
      const url = new URL(anchor.href);
      if (bySlug.has(suffix)) {
        const cardOnly = localized && !id.endsWith('-details') && anchor.lang !== 'hu';
        url.hash = anchor.lang === 'hu' || cardOnly ? suffix : suffix+'-details';
      }
      else if (id === 'tanarok' || id === 'team') url.hash = anchor.lang === 'hu' ? 'tanarok':'team';
      else if (id === 'terulet-kereso') url.hash = id;
      anchor.href = url.href;
    });
  }
  function icon(key) {
    const def = window.BMI_AREA_ICONS?.definitions[key];
    const node = el('span','ts-icon');
    node.setAttribute('aria-hidden','true');
    if (def) node.innerHTML = '<svg viewBox="0 0 24 24">'+def[1]+'</svg>';
    return node;
  }
  function setupFinderAccordion() {
    const index = document.querySelector('.index');
    if (!index) return null;
    const sec = el('section','teacher-area-search');
    sec.id = 'terulet-kereso';
    const wrap = el('div','wrap'), head = el('div','ts-head');
    const title = el('h2','',text.find), intro = el('p','',text.intro);
    head.append(title,intro);
    const panel = el('div');
    panel.id = 'teacher-finder-panel';
    const cats = el('div','ts-cats'), results = el('div','ts-results');
    results.setAttribute('aria-live','polite');
    panel.append(cats,results); wrap.append(head,panel); sec.append(wrap); index.before(sec);
    finder = appendDisclosure(title,panel,getHash()==='terulet-kereso');
    return {cats,results};
  }
  function relatedLinks(mapping) {
    for (const [slug,person] of bySlug) {
      if (person.panel.querySelector('.program-links')) continue;
      const local = [...(person.card?.querySelectorAll('.teacher-program-links a') || [])];
      const programs = local.length
        ? local.map(a => ({url:a.href,label:a.textContent.trim()}))
        : (mapping.get(slug) || []);
      if (!programs.length) continue;
      const box = el('div','program-links');
      const list = el('div','program-link-list');
      for (const item of programs) {
        const url = safeLink(item.url);
        if (url) list.append(link(item.label,url,'',true));
      }
      if (!list.childElementCount) continue;
      box.append(el('strong','',text.linked),list);
      person.panel.prepend(box);
    }
  }
  const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  function profileIcons(mapping) {
    for (const [slug,person] of bySlug) {
      const title = person.panel.previousElementSibling?.querySelector('.profile-title');
      if (!title || title.querySelector('.bmi-area-icons')) continue;
      const cats = [...new Set((mapping.get(slug)||[]).map(p=>p.primaryCategory6))].filter(key=>ids.includes(key)).slice(0,3);
      if (!cats.length) continue;
      const icons = el('span','bmi-area-icons');
      icons.setAttribute('aria-hidden','true');
      cats.forEach(key => { const mark = icon(key); mark.classList.add('bmi-area-icon'); mark.title = text.areas[ids.indexOf(key)]; icons.append(mark); });
      title.append(icons);
    }
  }
  function programRows(mapping) {
    const unique = new Map(), mappedIds = new Set(), mappedUrls = new Set();
    const current = !localized && Array.isArray(window.BMI_FINDER?.programs) ? window.BMI_FINDER.programs : [];
    const detail = new Map(current.flatMap(p => [[p.id,p],[p.url,p]]));
    for (const [slug,programs] of mapping) for (const p of programs) {
      const person = bySlug.get(slug), url = safeLink(p.url);
      if (!person || !url || !ids.includes(p.primaryCategory6)) continue;
      const live = detail.get(p.id) || detail.get(p.url);
      mappedIds.add(p.id); mappedUrls.add(url);
      unique.set(slug+'|'+(p.id || url),{person,url,area:p.primaryCategory6,label:p.label,when:live?.when,where:live?.location});
    }
    // Preserve the live HU catalogue's additional programs without assigning them
    // to a profile on a fuzzy substring match.
    for (const p of current) {
      const url = safeLink(p.url), area = p.primaryCategory6 || window.BMI_PROGRAM_TAXONOMY?.classify?.(p);
      if (!url || mappedIds.has(p.id) || mappedUrls.has(url) || !ids.includes(area)) continue;
      const names = [p.teacher,p.teacherContact].filter(Boolean).join(' és ');
      const exactNames = names.replace(/\([^)]*\)/g,' ').split(/\s+és\s+|\s*;\s*|\s*\/\s*/).map(n=>normalize(n.replace(/,.*$/,'')));
      const people = [...bySlug.values()].filter(person=>exactNames.includes(normalize(person.name)));
      for (const person of people.length ? people : [{name:p.teacherContact || p.teacher || text.leader}]) {
        unique.set((person.href||'external')+'|'+(p.id||url),{person,url,area,label:p.name,when:p.when,where:p.location});
      }
    }
    return [...unique.values()];
  }
  function populateFinder(ui,rows) {
    let area = null;
    function render(id) {
      area = id;
      ui.cats.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.area===area)));
      ui.results.replaceChildren();
      const matches = rows.filter(r => r.area===area).sort((a,b) => a.person.name.localeCompare(b.person.name,lang) || (a.label || '').localeCompare(b.label || '',lang));
      if (!matches.length) { ui.results.append(el('p','ts-empty',text.empty)); return; }
      const title = el('div','ts-result-title');
      title.append(icon(area),el('strong','',text.areas[ids.indexOf(area)]));
      const grid = el('div','ts-grid');
      for (const r of matches) {
        const card = el('article','ts-card');
        const teacher = r.person.href ? link('',r.person.href,'ts-teacher-link') : el('div','ts-teacher-link is-static');
        teacher.append(el('span','ts-teacher-name',r.person.name),el('span','ts-profile-cta',r.person.href ? text.details+' →' : text.leader));
        card.append(teacher,link(r.label || text.programSource,r.url,'ts-program',true));
        const meta = el('dl');
        for (const [label,value] of [[text.when,r.when],[text.where,r.where]]) {
          if (!value) continue;
          const wrapper = el('div');
          const datum = el('dd');
          if (label === text.where) datum.append(link(value+' ↗','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(value),'ts-map-link',true));
          else datum.textContent = value;
          wrapper.append(el('dt','',label),datum);
          meta.append(wrapper);
        }
        if (meta.childElementCount) card.append(meta);
        grid.append(card);
      }
      ui.results.append(title,grid);
    }
    ids.forEach((id,i) => {
      const b = button('');
      b.dataset.area = id;
      b.setAttribute('aria-pressed','false');
      b.append(icon(id),el('span','',text.areas[i]));
      b.addEventListener('click',() => render(id));
      ui.cats.append(b);
    });
    ui.results.replaceChildren();
  }
  function init() {
    setupNavigation();
    setupTeacherIndexAccordion();
    setupProfileAccordions();
    const ui = setupFinderAccordion();
    setupAnchors();
    if (!ui) return;
    ui.results.textContent = text.pending;
    if (window.BMI_PROGRAM_TAXONOMY?.apply) window.BMI_PROGRAM_TAXONOMY.apply();
    fetch('/teacher-program-map.json',{credentials:'same-origin'})
      .then(res => { if (!res.ok) throw new Error('program map'); return res.json(); })
      .then(data => {
        if (!data.teachers || typeof data.teachers !== 'object') throw new Error('program map');
        const mapping = new Map(Object.entries(data.teachers).flatMap(([url,programs]) => {
          try { const id = new URL(url).hash.slice(1); return id && Array.isArray(programs) ? [[id,programs]] : []; }
          catch { return []; }
        }));
        relatedLinks(mapping);
        profileIcons(mapping);
        populateFinder(ui,programRows(mapping));
      })
      .catch(() => { relatedLinks(new Map()); ui.results.textContent = text.error; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
