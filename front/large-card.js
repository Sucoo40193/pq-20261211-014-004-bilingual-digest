import {actions, button, element, heading, p, photo} from './ui.js';

const reasons = {
  untranslated: '尚未收到译文',
  unreviewed: '译文尚待审校',
  incompatible: '译文只适用于图文同展',
};

function fallbackNote(reason) {
  return element('p', {class: 'note fallback', 'data-fallback': reason},
    'Fallback · Chinese original shown · ' + (reasons[reason] ?? reason));
}

export function largeCard(host, card, close) {
  const guide = card.english ?? {text: card.story, fallback: true, reason: 'untranslated'};
  const reading = element('div', {class: 'reading', 'data-reading': true, lang: 'zh-CN'});
  const chooser = element('div', {class: 'controls', 'aria-label': '导览语言'});

  function show(next) {
    reading.lang = next === 'en' ? 'en' : 'zh-CN';
    reading.replaceChildren(...(next === 'en'
      ? [guide.fallback ? fallbackNote(guide.reason) : null, p(guide.text)].filter(Boolean)
      : [p(card.story)]));
    for (const control of chooser.querySelectorAll('[data-guide-lang]')) {
      control.setAttribute('aria-pressed', String(control.dataset.guideLang === next));
    }
  }

  function choice(value, label) {
    return button(label, () => show(value), {'data-guide-lang': value, class: 'alt', type: 'button'});
  }

  chooser.append(choice('zh', '中文'), choice('en', 'English'));

  const view = element('div', {class: 'cover frame'}, heading(3, card.title),
    p('第 ' + card.version + ' 刊 · ' + card.nickname, {class: 'note', 'data-card-title': card.id}));
  if (card.artwork) {
    const caption = element('figcaption', {class: 'note'}, '合成图样');
    view.append(element('figure', {}, photo(card.artwork, true), caption));
  }
  view.append(chooser, reading, actions(button('收起明信片', close, {class: 'alt'})));
  show('zh');
  host.replaceChildren(view);
}
