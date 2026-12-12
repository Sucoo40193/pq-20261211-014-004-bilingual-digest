import {area, areas, publishedCard} from '../archives/collection.js';

export class RuleError extends Error {
  constructor(code, message, status = 409, details = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function requireRule(condition, code, message, status, details) {
  if (!condition) throw new RuleError(code, message, status, details);
}

const media = {none: [], text: ['text'], image: ['text', 'image']};

export function known(section) {
  const found = area(section);
  requireRule(found, 'unknown_area', '没有这个展段', 404);
  return found;
}

export function text(value, label, limit) {
  requireRule(typeof value === 'string', 'bad_input', '请输入' + label, 422);
  const clean = value.trim();
  requireRule(clean.length && clean.length <= limit && !/[\u0000-\u001f]/u.test(clean),
    'bad_input', label + '长度或格式有误', 422);
  return clean;
}

export function canDisplay(post, mode) {
  return Boolean(post && Object.hasOwn(media, post.consent) &&
    media[post.consent].includes(mode) && (mode !== 'image' || post.artwork));
}

const translationStates = {pending: 'pending', approved: 'approved', review: 'pending', draft: 'pending',
  reviewed: 'approved', confirmed: 'approved', certified: 'approved'};
const translationScopes = {general: 'general', generic: 'general', universal: 'general',
  standalone: 'general', shared: 'general', common: 'general', text: 'general',
  image: 'image', photo: 'image', picture: 'image', illustrated: 'image', visual: 'image',
  dependent: 'image'};

export function translationOf(state, id) {
  return state?.translations?.[id] ?? null;
}

export function translationFits(translation, mode) {
  return Boolean(translation && translation.status === 'approved' &&
    (translation.scope === 'general' || (translation.scope === 'image' && mode === 'image')));
}

export function translationMismatch(translation, mode) {
  return Boolean(translation && translation.scope === 'image' && mode !== 'image');
}

function firstOf(input, keys) {
  for (const key of keys) if (input[key] !== undefined && input[key] !== null) return input[key];
  return undefined;
}

function translationStatus(value, fallback = 'pending') {
  if (value === undefined || value === null || value === '') return fallback;
  const normal = String(value).trim().toLowerCase();
  requireRule(Object.hasOwn(translationStates, normal), 'bad_translation',
    '英文摘要审校状态不正确', 422);
  return translationStates[normal];
}

function translationScope(value) {
  if (value === undefined || value === null || value === '') return 'general';
  const normal = String(value).trim().toLowerCase();
  requireRule(Object.hasOwn(translationScopes, normal), 'bad_translation',
    '英文摘要适用范围不正确', 422);
  return translationScopes[normal];
}

export function translationRecord(input, post, at) {
  const text = requireTextForTranslation(input);
  const scope = translationScope(firstOf(input, ['scope', 'kind', 'type', 'binding', 'displayMode']));
  requireRule(scope !== 'image' || canDisplay(post, 'image'), 'translation_scope',
    '这份英文摘要依赖配图，但明信片没有图文展出的授权', 409, {id: post.id});
  return {text, scope, status: 'pending', updatedAt: at, reviewedAt: null};
}

function requireTextForTranslation(input) {
  let value = firstOf(input, ['text', 'english', 'summary', 'guide', 'translation']);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    value = firstOf(value, ['text', 'english', 'summary', 'guide']);
  }
  return text(value, '英文导览摘要', 400);
}

function batchOf(input, keys) {
  for (const key of keys) {
    if (Array.isArray(input[key])) return input[key];
  }
  return null;
}

function identify(entry, parent) {
  const id = firstOf(entry, ['id', 'post', 'postId']) ?? firstOf(parent, ['id', 'post', 'postId']);
  requireRule(typeof id === 'string' && id.length, 'invalid_card', '未选择有效明信片', 422);
  return id;
}

function transformTranslations(state, posts, input, apply) {
  const batch = batchOf(input, ['translations', 'entries', 'items']);
  const entries = batch ?? [input];
  const translations = {...(state.translations ?? {})};
  const changed = [];
  const seen = new Set();
  for (const entry of entries) {
    requireRule(entry && typeof entry === 'object', 'bad_translation', '英文摘要格式不正确', 422);
    const id = identify(entry, batch ? {} : input);
    requireRule(!seen.has(id), 'duplicated_card', '同一张明信片只保留一份英文摘要', 422);
    seen.add(id);
    const post = posts.get(id);
    requireRule(post?.id === id, 'missing_letter', '找不到这封来信', 404, {id});
    const record = apply(entry, post, translations[id]);
    translations[id] = record;
    changed.push({id, translation: record});
  }
  return {state: {...state, revision: state.revision + 1, translations}, changed};
}

export function saveTranslations(state, posts, input, at) {
  return transformTranslations(state, posts, input, (entry, post) => translationRecord(entry, post, at));
}

export function reviewTranslations(state, posts, input, at) {
  return transformTranslations(state, posts, input, (entry, post, current) => {
    requireRule(current, 'missing_translation', '这张明信片还没有英文摘要', 404, {id: post.id});
    const status = translationStatus(firstOf(entry, ['status', 'state']) ??
      (entry.approved === true ? 'approved' : entry.approved === false ? 'pending' : undefined), 'approved');
    return {...current, status, updatedAt: at, reviewedAt: status === 'approved' ? at : null};
  });
}

export function arrange(state, posts, section, picks) {
  const spec = known(section);
  requireRule(Array.isArray(picks) && picks.length <= spec.limit, 'capacity', '展段最多三张明信片');
  const selected = new Set();
  const next = picks.map(entry => {
    requireRule(entry && typeof entry.id === 'string', 'invalid_card', '未选择有效明信片', 422);
    const post = posts.get(entry.id);
    requireRule(post?.area === section, 'wrong_area', '明信片属于另一展段');
    requireRule(!selected.has(entry.id), 'duplicated_card', '同一张明信片只占一个展位');
    requireRule(canDisplay(post, entry.mode), 'permission', '投稿没有这个展示许可', 409, {id: entry.id});
    selected.add(entry.id);
    return {id: entry.id, mode: entry.mode};
  });
  const same = JSON.stringify(state.slots[section]) === JSON.stringify(next);
  requireRule(!same, 'unchanged', '排版没有变化');
  return {...state, revision: state.revision + 1, slots: {...state.slots, [section]: next}};
}

function guideOf(card, translation, mode) {
  if (translationFits(translation, mode)) {
    return {text: translation.text, fallback: false, scope: translation.scope};
  }
  return {text: card.story, fallback: true,
    reason: !translation ? 'untranslated' : translation.status !== 'approved' ? 'unreviewed' : 'incompatible'};
}

export function englishOf(card) {
  return card.english ?? {text: card.story, fallback: true, reason: 'untranslated'};
}

export function release(state, posts, title, version, at) {
  const name = text(title, '刊名', 56);
  const expected = areas.filter(section => state.slots[section.id].length === 0).map(item => item.id);
  requireRule(!expected.length, 'incomplete', '每个展段至少选一张明信片', 409, {areas: expected});
  const mismatched = [];
  const sections = areas.map(section => ({...section, cards: state.slots[section.id].map(pick => {
    const source = posts.get(pick.id);
    requireRule(canDisplay(source, pick.mode), 'permission', '有明信片的展示许可未确认', 409, {id: pick.id});
    const translation = translationOf(state, pick.id);
    if (translationMismatch(translation, pick.mode)) mismatched.push({id: pick.id, area: section.id});
    const card = publishedCard(source, pick.mode);
    return {...card, english: guideOf(card, translation, pick.mode)};
  })}));
  requireRule(!mismatched.length, 'translation_mismatch',
    '有英文摘要依赖配图同展，但工作稿已改为纯文字，请重新处理译文', 409, {cards: mismatched});
  return {name, version, from: state.revision, at, sections};
}

export function listOf(record) {
  const {name, version, at, from} = record;
  return {name, version, at, from, sections: record.sections.map(({id, title, line, era, cards}) =>
    ({id, title, line, era, count: cards.length}))};
}

export function publicSection(record, section) {
  known(section);
  const found = record.sections.find(item => item.id === section);
  const {cards, ...overview} = found;
  return {version: record.version, ...overview, cards: cards.map(({id, title, nickname, mode, artwork}) =>
    ({id, title, nickname, mode, tile: artwork && '/api/art/' + artwork + '/tile.png'}))};
}

export function publicCard(record, section, id) {
  known(section);
  const source = record.sections.find(candidate => candidate.id === section).cards.find(item => item.id === id);
  requireRule(source, 'not_exhibited', '这一刊的展段没有该明信片', 404);
  const {artwork, english, ...copy} = source;
  return {...copy, english: english ?? {text: source.story, fallback: true, reason: 'untranslated'},
    section, version: record.version, artwork: artwork && '/api/art/' + artwork + '/detail.png'};
}

export function canFetchArtwork(record, key) {
  return record.sections.some(section => section.cards.some(card => card.artwork === key));
}
