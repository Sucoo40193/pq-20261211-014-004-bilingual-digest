import {request} from './api.js';
import {actions, box, button, element, heading, p} from './ui.js';

const badges = {empty: '待选片', blocked: '需重新确认公开范围', ready: '展位和授权已核对'};
const statusText = {
  added: '新增', format: '切换展示方式', moved: '调整位次', same: '沿用',
};
const binding = {general: '通用译文', image: '依赖配图同展'};

function translationNote(record) {
  return record ? (record.status === 'approved' ? '已审定' : '待审校') + ' · ' + binding[record.scope] : '尚无英文摘要';
}

function compared(data) {
  const list = element('ol', {class: 'picks'});
  for (const row of data.draft) {
    const before = row.was === null ? '' : ' · 原第 ' + row.was + ' 位';
    list.append(element('li', {},
      heading(3, row.title), p('第 ' + row.order + ' 位' + before + ' · ' + statusText[row.change]),
      p(row.nickname + (row.mode === 'text' ? ' · 刊载文字' : ' · 刊载图文'), {class: 'note'}),
      p('英文摘要 · ' + translationNote(row.translation), {class: 'note'}),
      row.mismatch ? p('译文依赖配图同展，本稿为纯文字展签。请重新处理译文或改回图文。',
        {class: 'error', 'data-mismatch': row.id}) : null));
  }
  for (const drop of data.dropped) {
    list.append(element('li', {}, heading(3, drop.title), p('原第 ' + drop.order + ' 位 · 本稿移出',
      {class: 'note'})));
  }
  return list;
}

export async function checklist(host, areas, signal, select) {
  const current = await request('proof', {signal});
  if (signal.aborted) return;
  let local;
  const panel = element('div', {class: 'cover', 'aria-live': 'polite'});
  const grid = element('ul', {class: 'strips'});
  for (const entry of current.sections) {
    const area = areas.find(item => item.id === entry.id);
    const note = entry.state === 'blocked' && entry.reason === 'translation_mismatch'
      ? p('译文与展示方式不符 · ' + entry.blocked.join('、'), {class: 'error'}) : null;
    grid.append(element('li', {class: 'frame'},
      heading(3, area.title),
      p(entry.count + ' / ' + entry.limit + ' 张 · ' + badges[entry.state]),
      note,
      actions(button('比较当前稿', () => compare(entry.id), {'data-compare': entry.id}),
        button('去选明信片', () => select(entry.id), {class: 'alt'}))));
  }
  host.replaceChildren(heading(2, '核对待发工作稿'), p('工作稿 ' + current.revision, {'data-proof': current.revision}),
    current.ready ? p('译文与展示方式核对通过。', {class: 'note'}) : null,
    grid, panel);

  async function compare(id) {
    local?.abort();
    local = new AbortController();
    const scope = AbortSignal.any([signal, local.signal]);
    panel.textContent = '正在比较…';
    try {
      const data = await request('proof/' + id, {signal: scope});
      if (scope.aborted) return;
      panel.replaceChildren(box(heading(3, data.area),
        p('第 ' + data.before + ' 刊与工作稿 ' + data.revision),
        p(data.draft.length + ' 个展位，最多 ' + data.capacity), compared(data)));
    } catch (error) {
      if (!scope.aborted) panel.textContent = error.message;
    }
  }
}
