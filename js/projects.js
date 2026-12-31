import { projects } from './project-data.js?v=49419e05ddd7';
import { currentLanguage, translate } from './i18n.js?v=49419e05ddd7';

const list = document.querySelector('.project-list');
const reader = document.querySelector('#project-reader');
const content = reader.querySelector('.project-content');
const close = document.querySelector('#project-close');
let active = null;
let returnScroll = 0;

const projectLanguages = ['zh', 'en', 'ja', 'ko', 'ru'];
const contentLanguage = () => projectLanguages.includes(currentLanguage()) ? currentLanguage() : 'en';

function projectRow(project, language) {
  const row = document.createElement('li');
  const link = document.createElement('a');
  link.href = '#project/' + project.slug;
  link.lang = language;
  link.dir = 'ltr';
  if (project.thumb) {
    const image = document.createElement('img');
    image.src = project.thumb;
    image.alt = '';
    image.width = 104;
    image.height = 72;
    image.loading = 'lazy';
    link.append(image);
  } else link.classList.add('text-project');
  const title = document.createElement('span');
  title.textContent = project.title[language];
  link.append(title);
  row.append(link);
  return row;
}

function renderList() {
  list.replaceChildren(...projects.filter(project => !project.parent)
    .map(project => projectRow(project, contentLanguage())));
}

function createFigure(image, language, loading = 'lazy') {
  const figure = document.createElement('figure');
  if (image.wide) figure.classList.add('wide');
  const link = document.createElement('a');
  link.href = image.original || image.src;
  link.target = '_blank';
  link.rel = 'noopener';
  const picture = document.createElement('img');
  if (image.size) [picture.width, picture.height] = image.size;
  picture.src = image.src;
  picture.alt = image.caption[language];
  picture.loading = loading;
  picture.decoding = 'async';
  const caption = document.createElement('figcaption');
  caption.textContent = image.caption[language];
  link.append(picture);
  figure.append(link, caption);
  return figure;
}

// Illustrated contents stay inside the existing project reader and its back stack.
function chapterLink(project, slug, text) {
  const link = document.createElement('a');
  link.href = '#project/' + project.slug + (slug ? '/' + slug : '');
  link.dataset.chapterLink = slug;
  link.textContent = text;
  return link;
}

function backToContents(project) {
  const link = chapterLink(project, '', '↑');
  link.setAttribute('aria-label', translate('projectContent'));
  return link;
}

function renderChapters(project, language, nav, gallery, processLabel) {
  const index = document.createElement('div');
  index.className = 'chapter-index';
  const stories = project.chapters.map((chapter, i) => {
    const link = chapterLink(project, chapter.slug, chapter.label[language]);
    const thumb = document.createElement('img');
    thumb.src = chapter.thumb;
    thumb.alt = '';
    thumb.decoding = 'async';
    link.prepend(thumb);
    index.append(link);

    const section = document.createElement('section');
    section.className = 'project-chapter';
    section.dataset.chapter = chapter.slug;
    const heading = document.createElement('h2');
    heading.id = 'chapter-' + chapter.slug;
    section.setAttribute('aria-labelledby', heading.id);
    const number = document.createElement('span');
    number.textContent = String(i + 1).padStart(2, '0');
    number.setAttribute('aria-hidden', 'true');
    heading.append(number, chapter.title[language], backToContents(project));
    const text = document.createElement('p');
    text.textContent = chapter.description[language];
    const images = document.createElement('div');
    images.className = 'chapter-images';
    images.append(...chapter.images.map((image, j) =>
      createFigure(image, language, !i && !j ? 'eager' : 'lazy')));
    section.append(heading, text, images);
    return section;
  });
  const meta = document.createElement('div');
  meta.className = 'chapter-meta';
  const tools = document.createElement('span');
  tools.textContent = project.medium;
  meta.append(tools, chapterLink(project, 'process', processLabel + ' ↓'));
  nav.replaceChildren(meta, index);
  gallery.replaceChildren(...stories);
}

function jumpToChapter(slug) {
  const target = slug === 'process' ? content.querySelector('.project-process') :
    [...content.querySelectorAll('.project-chapter')].find(section => section.dataset.chapter === slug);
  if (!target) {
    reader.scrollTop = 0;
    close.focus({ preventScroll: true });
    return;
  }
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

content.addEventListener('click', event => {
  const link = event.target.closest('[data-chapter-link]');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.replaceState(history.state, '', link.hash);
  jumpToChapter(link.dataset.chapterLink);
});

function renderProject(project) {
  const language = contentLanguage();
  content.classList.toggle('has-chapters', !!project.chapters);
  content.lang = language;
  content.dir = 'ltr';
  close.setAttribute('aria-label', translate('back'));
  document.querySelector('#project-title').textContent = project.title[language];
  reader.querySelector('.project-description').textContent = project.description[language];
  close.href = project.parent ? '#project/' + project.parent : '#projects';

  const children = content.querySelector('.project-children');
  children.hidden = !project.collection;
  children.setAttribute('aria-label', translate('selectWork'));
  children.replaceChildren(...projects.filter(item => item.parent === project.slug)
    .map(item => projectRow(item, language)));
  for (const selector of ['.project-sections', '.project-gallery', '.project-process', '.project-credit']) {
    content.querySelector(selector).hidden = !!project.collection;
  }

  let links = content.querySelector('.project-repository');
  if (!links) {
    links = document.createElement('div');
    links.className = 'project-repository';
    content.querySelector('.project-description').after(links);
  }
  links.replaceChildren();
  const destinations = project.repository
    ? [{ url: project.repository, label: translate('sourceCode') }]
    : project.links || [];
  for (const { url, label } of destinations) {
    const link = document.createElement('a');
    link.href = url;
    link.textContent = typeof label === 'string' ? label : label[language];
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (links.childElementCount) links.append('\u2003');
    links.append(link);
  }
  links.hidden = !destinations.length;
  if (project.collection) return;

  const sections = content.querySelector('.project-sections');
  sections.setAttribute('aria-label', translate('projectContent'));
  const processLabel = project.process.label?.[language] || translate('makingOf');
  const gallery = reader.querySelector('.project-gallery');
  gallery.dataset.layout = project.chapters ? 'chapters' : 'landscape';
  if (project.chapters) {
    renderChapters(project, language, sections, gallery, processLabel);
  } else {
    const buttons = [];
    if (project.gallery.length) buttons.push(['.project-gallery', translate('gallery')]);
    buttons.push(['.project-process', processLabel]);
    sections.replaceChildren(...buttons.map(([selector, text]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.projectScroll = selector;
      button.textContent = text;
      return button;
    }));
    gallery.hidden = !project.gallery.length;
    gallery.replaceChildren(...project.gallery.map((image, index) =>
      createFigure(image, language, index === 0 ? 'eager' : 'lazy')
    ));
  }

  const processTitle = content.querySelector('#project-process-title');
  processTitle.textContent = processLabel;
  if (project.chapters) processTitle.append(backToContents(project));
  content.querySelector('.project-tools').textContent = typeof project.process.tools === 'string'
    ? project.process.tools : project.process.tools[language];
  content.querySelector('.project-process-steps').replaceChildren(
    ...project.process.steps.map(step => {
      const section = document.createElement('section');
      section.className = 'process-step';
      const heading = document.createElement('h3');
      heading.textContent = step.title[language];
      const body = document.createElement('p');
      body.textContent = step.body[language];
      section.append(heading, body);
      if (step.image) section.append(createFigure(step.image, language));
      return section;
    })
  );

  const credit = reader.querySelector('.project-credit');
  credit.replaceChildren(project.credit[language]);
  for (const source of project.sources || []) {
    const link = document.createElement('a');
    link.href = source.url;
    link.textContent = typeof source.label === 'string' ? source.label : source.label[language];
    link.target = '_blank';
    link.rel = 'noopener';
    credit.append(' ', link);
  }
  credit.hidden = !credit.textContent;
}

content.querySelector('.project-sections').addEventListener('click', event => {
  const button = event.target.closest('[data-project-scroll]');
  if (!button) return;
  content.querySelector(button.dataset.projectScroll).scrollIntoView({ block: 'start' });
});

function route() {
  const [slug, chapter] = location.hash.startsWith('#project/') ? location.hash.slice(9).split('/') : [];
  const project = projects.find(item => item.slug === slug);
  if (project) {
    if (reader.hidden) returnScroll = scrollY;
    if (active !== project) {
      renderProject(project);
      reader.scrollTop = 0;
      active = project;
    }
    reader.hidden = false;
    document.documentElement.classList.add('viewing-project');
    if (active.chapters && chapter) {
      jumpToChapter(chapter);
      const hash = location.hash;
      document.fonts.ready.then(() => {
        if (location.hash === hash && active === project) jumpToChapter(chapter);
      });
    } else {
      if (project.chapters) reader.scrollTop = 0;
      close.focus({ preventScroll: true });
    }
  } else if (!reader.hidden) {
    reader.hidden = true;
    document.documentElement.classList.remove('viewing-project');
    const link = list.querySelector('a[href="#project/' + active.slug + '"]');
    active = null;
    if (returnScroll > 0) scrollTo(0, returnScroll);
    else dispatchEvent(new HashChangeEvent('hashchange'));
    link?.focus({ preventScroll: true });
  }
}

function openProject(event) {
  const link = event.target.closest('a');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.pushState({ fromProjects: true }, '', link.hash);
  route();
}
list.addEventListener('click', openProject);
content.querySelector('.project-children').addEventListener('click', openProject);
close.addEventListener('click', event => {
  event.preventDefault();
  if (history.state?.fromProjects) history.back();
  else {
    history.replaceState(null, '', active?.parent ? '#project/' + active.parent : '#projects');
    route();
  }
});
addEventListener('keydown', event => {
  if (event.key === 'Escape' && !reader.hidden && !document.querySelector('dialog[open]')) close.click();
});
addEventListener('popstate', route);
addEventListener('hashchange', route);
addEventListener('site-language-change', () => {
  renderList();
  close.setAttribute('aria-label', translate('back'));
  if (active) {
    const progress = reader.scrollTop / Math.max(1, reader.scrollHeight - reader.clientHeight);
    renderProject(active);
    reader.scrollTop = progress * Math.max(0, reader.scrollHeight - reader.clientHeight);
  }
});

renderList();
route();
