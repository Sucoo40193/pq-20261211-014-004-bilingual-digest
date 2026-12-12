import {request} from './api.js';
import {actions, box, button, element, heading, p} from './ui.js';

const statusText = {pending: '待审校', approved: '已审定'};
const scopeText = {general: '通用译文', image: '依赖配图同展'};

function label(record) {
  return record ? statusText[record.status] + ' · ' + scopeText[record.scope] : '尚无英文摘要';
}

function entry(item, record, send) {
  const field = element('textarea', {name: 'english', maxlength: 400, rows: 4, 'data-english': item.id});
  field.value = record?.text ?? '';
  const scope = element('select', {name: 'scope', 'data-scope': item.id},
    element('option', {value: 'general'}, '通用译文（文字、图文都适用）'),
    element('option', {value: 'image'}, '依赖配图同展（仅图文）'));
  scope.value = record?.scope ?? 'general';
  const save = button('保存为待审校', () => send('translation', {
    id: item.id, text: field.value, scope: scope.value,
  }), {'data-translate': item.id, class: 'alt'});
  const review = button('审定通过', () => send('review', {id: item.id, status: 'approved'}),
    {'data-review': item.id, disabled: !record});
  const withdraw = button('撤回待审校', () => send('review', {id: item.id, status: 'pending'}),
    {'data-withdraw': item.id, disabled: record?.status !== 'approved', class: 'alt'});
  return box(heading(3, item.title),
    p(item.nickname + ' · ' + label(record), {class: 'note', 'data-translation-state': item.id}),
    element('label', {}, '英文导览摘要', field),
    element('label', {}, '适用范围', scope),
    actions(save, review, withdraw));
}

export async function translationDesk(host, options) {
  const {area, signal, snapshot, send} = options;
  const draft = snapshot();
  const data = await request('draft/' + area, {signal});
  if (signal.aborted) return;
  const translations = draft.translations ?? {};
  const field = element('div', {});
  field.replaceChildren(...data.entries.map(item => entry(item, translations[item.id], send)));
  host.replaceChildren(heading(2, area.title + ' · 英文审校'),
    p('工作稿 ' + draft.revision + ' · 未审定译稿不会进入公开展墙、展签检索或展签下载。', {'data-english-desk': area}),
    p('依赖配图同展的译文只适用于图文展签；改排为纯文字后须重新处理译文，否则无法签发。', {class: 'note'}),
    field);
}
