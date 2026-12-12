import {request} from './api.js';
import {actions, box, button, element, form, heading, p} from './ui.js';

const consent = {image: '可展出文字与图样', text: '授权文字', none: '仅供工作台查阅'};
const review = {pending: '待审校', approved: '已审定'};
const binding = {general: '通用译文', image: '依赖配图同展'};

function title(field) {
  return consent[field];
}

function translationNote(record) {
  return record ? review[record.status] + ' · ' + binding[record.scope] : '尚无英文摘要';
}

export async function curator(host, options) {
  const top = await request('draft', {signal: options.signal});
  if (options.signal.aborted) return;
  const sidebar = element('div', {});
  const editor = element('div', {});
  const version = p('', {'data-working': true});
  const publishHost = element('div', {});
  const letterPanel = element('div', {});
  let inspecting;
  host.replaceChildren(heading(2, '策展工作台'), version, sidebar, editor, publishHost, letterPanel);

  let revision = top.revision;
  let draft = top;
  let pickedArea = top.areas[0].id;
  let currentTray;
  let mode = 'tray';

  function blocks() {
    return (draft.readiness?.sections ?? []).filter(item => item.state === 'blocked');
  }

  function status() {
    version.textContent = '工作稿 ' + revision + ' · 最近第 ' + draft.latest.version + ' 刊';
    const missing = draft.areas.filter(item => !draft.slots[item.id].length).map(item => item.title);
    const mismatch = blocks().filter(item => item.reason === 'translation_mismatch').flatMap(item => item.blocked);
    const control = element('button', {type: 'submit', 'data-publish': true}, '签发展刊');
    control.disabled = missing.length > 0 || blocks().length > 0 || draft.latest.from === revision;
    const name = element('input', {name: 'name', maxlength: 56, required: true});
    const warnings = [];
    if (missing.length) warnings.push('待选明信片的展段 · ' + missing.join('、'));
    if (mismatch.length) warnings.push('英文译文与展示方式不符，须重新处理 · ' + mismatch.join('、'));
    const permission = blocks().filter(item => item.reason === 'permission').map(item => item.id);
    if (permission.length) warnings.push('公开范围需重新确认 · ' + permission.join('、'));
    publishHost.replaceChildren(box(heading(3, '发布展刊'),
      p(warnings.length ? warnings.join('；') : '每个展段已有选卡，译文核对通过。', {class: warnings.length ? 'error' : 'note',
        'data-publish-state': true}),
      form(data => send('publish', {name: data.get('name')}), element('label', {}, '新刊名称', name), actions(control))));
  }

  async function send(action, input) {
    return options.send(action, {...input, revision}, async result => {
      revision = Math.max(revision, result.revision);
      draft = await request('draft', {signal: options.signal});
      revision = draft.revision;
      status();
      if (action === 'publish') return;
      if (mode === 'translation') await translationView();
      else await tray(pickedArea);
    });
  }

  async function tray(id) {
    currentTray?.abort();
    inspecting?.abort();
    currentTray = new AbortController();
    mode = 'tray';
    pickedArea = id;
    const signal = AbortSignal.any([options.signal, currentTray.signal]);
    editor.textContent = '正在打开选片抽屉…';
    try {
      const data = await request('draft/' + id, {signal});
      if (signal.aborted) return;
      if (data.revision !== revision) {
        editor.replaceChildren(p('另一窗口更新了工作稿。', {class: 'note'}),
          actions(button('重新读取工作台', options.reopen, {class: 'alt'})));
        return;
      }
      const selected = data.picks.map(entry => ({...entry}));
      const spec = draft.areas.find(item => item.id === id);
      const names = new Map(data.entries.map(item => [item.id, item]));
      const selectedList = element('ol', {class: 'picks', 'aria-label': '当前选卡顺序'});
      const available = element('div', {});
      const saving = button('保存排版', () => send('layout', {area: id, picks: selected}),
        {'data-save-area': id});
      function move(index, delta) {
        const other = index + delta;
        [selected[index], selected[other]] = [selected[other], selected[index]];
        redraw();
      }
      function redraw() {
        selectedList.replaceChildren(...selected.map((item, index) =>
          element('li', {}, p((index + 1) + ' · ' + names.get(item.id).title + ' · ' +
            (item.mode === 'image' ? '图文' : '文字') + ' · ' + translationNote(names.get(item.id).translation)),
          actions(
            button('上移', () => move(index, -1), {disabled: !index, class: 'alt'}),
            button('下移', () => move(index, 1), {disabled: index + 1 === selected.length, class: 'alt'}),
            button('移除', () => { selected.splice(index, 1); redraw(); }, {'data-remove': item.id, class: 'alt'})))));
        available.replaceChildren(...data.entries.map(item => {
          const unavailable = selected.length >= spec.limit || selected.some(entry => entry.id === item.id);
          const modes = item.consent === 'image' ? ['image', 'text'] : item.consent === 'text' ? ['text'] : [];
          const candidates = modes.map(candidate => button(candidate === 'image' ? '图文入展' : '文字入展', () => {
            selected.push({id: item.id, mode: candidate});
            redraw();
          }, {disabled: unavailable, 'data-add': item.id + '-' + candidate, class: 'alt'}));
          return box(heading(3, item.title), p(item.story), p(item.nickname + ' · ' + title(item.consent), {class: 'note'}),
            p('英文摘要 · ' + translationNote(item.translation), {class: 'note'}),
            actions(...candidates));
        }));
      }
      redraw();
      editor.replaceChildren(box(heading(3, spec.title + '选片'), p('展位上限 ' + spec.limit),
        selectedList, actions(saving), available));
    } catch (error) {
      if (!signal.aborted) editor.textContent = error.message;
    }
  }

  async function translationView() {
    currentTray?.abort();
    inspecting?.abort();
    inspecting = new AbortController();
    mode = 'translation';
    const signal = AbortSignal.any([inspecting.signal, options.signal]);
    editor.textContent = '正在打开英文审校…';
    try {
      const {translationDesk} = await import('./translation.js');
      if (!signal.aborted) await translationDesk(editor, {area: pickedArea, signal, snapshot: () => draft, send});
    } catch (error) {
      if (!signal.aborted) editor.textContent = error.message;
    }
  }

  async function preview() {
    currentTray?.abort();
    inspecting?.abort();
    inspecting = new AbortController();
    const signal = AbortSignal.any([inspecting.signal, options.signal]);
    editor.textContent = '正在核对当前稿…';
    try {
      const {checklist} = await import('./checklist.js');
      if (!signal.aborted) await checklist(editor, top.areas, signal, tray);
    } catch (error) {
      if (!signal.aborted) editor.textContent = error.message;
    }
  }

  async function registerView() {
    currentTray?.abort();
    inspecting?.abort();
    inspecting = new AbortController();
    const signal = AbortSignal.any([inspecting.signal, options.signal]);
    const area = top.areas.find(item => item.id === pickedArea);
    editor.textContent = '正在打开来信簿…';
    try {
      const {register} = await import('./register.js');
      if (!signal.aborted) await register(editor, area, signal, tray);
    } catch (error) {
      if (!signal.aborted) editor.textContent = error.message;
    }
  }

  sidebar.replaceChildren(actions(...top.areas.map(area => button(area.title, () => tray(area.id),
    {'data-tray': area.id, class: 'alt'})),
  button('英文审校', translationView, {'data-english': true}),
  button('来信簿', registerView, {'data-intake-view': true}),
  button('检查当前工作稿', preview, {'data-preview': true}),
  button('模拟收信', async () => {
    try {
      const {letters} = await import('./letters.js');
      if (!options.signal.aborted) letters(letterPanel, top.areas, send, pickedArea, () => letterPanel.replaceChildren());
    } catch (error) {
      if (!options.signal.aborted) letterPanel.textContent = error.message;
    }
  }, {'data-contribute': true})));
  status();
  await tray(pickedArea);
}
