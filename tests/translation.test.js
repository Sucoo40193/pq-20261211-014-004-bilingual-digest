import assert from 'node:assert/strict';
import {test} from 'node:test';
import {areas} from '../archives/collection.js';
import {proof} from '../curation/preview.js';
import {publicCard} from '../curation/rules.js';
import {desk, section, submission, textCard, imageCard} from './helpers.js';

const translation = (changes = {}) => ({id: 'steps', text: 'After the rain the steps showed two shades of grey.',
  scope: 'general', ...changes});

test('translations start as a pending proposal and never leak before review', t => {
  const ledger = desk(t);
  const saved = ledger.commit('translation', 'english-saved', {...translation(), revision: 0});
  assert.equal(saved.revision, 1);
  assert.deepEqual(ledger.draft().translations.steps.status, 'pending');
  assert.deepEqual(saved.translations.map(item => [item.id, item.translation.status]), [['steps', 'pending']]);
  ledger.commit('layout', 'steps-image', {revision: 1, area: section,
    picks: [{id: 'steps', mode: 'image'}]});
  ledger.commit('publish', 'steps-pending', {revision: 2, name: '待审刊'});
  const card = publicCard(ledger.volume(2), section, 'steps');
  assert.equal(card.english.fallback, true);
  assert.equal(card.english.text, card.story);
  assert.equal(ledger.commit('review', 'english-reviewed', {revision: 2, id: 'steps', status: 'approved'})
    .translations[0].translation.status, 'approved');
  assert.equal(publicCard(ledger.volume(2), section, 'steps').english.fallback, true,
    'the signed edition keeps its frozen fallback');
  ledger.commit('publish', 'steps-approved', {revision: 3, name: '审定刊'});
  const latest = publicCard(ledger.volume(3), section, 'steps');
  assert.equal(latest.english.fallback, false);
  assert.match(latest.english.text, /After the rain/u);
});

test('approved translations freeze with the edition and untranslated cards fall back with a marker', t => {
  const ledger = desk(t);
  ledger.commit('layout', 'add-text', {revision: 0, area: section, picks: [imageCard, textCard]});
  ledger.commit('translation', 'add-english', {...translation({id: 'north-gate'}), revision: 1});
  ledger.commit('review', 'review-english', {revision: 2, id: 'north-gate', status: 'approved'});
  const issued = ledger.commit('publish', 'bilingual-issue', {revision: 3, name: '双语刊'});
  assert.equal(issued.volume.version, 2);
  const printed = proof(ledger.volume(2));
  assert.match(printed, /English guide \[EN\] After the rain/u);
  assert.match(printed, /English guide \[中文原文回退 · untranslated\] 木牌用粉笔画了两道线/u);
  const card = publicCard(ledger.volume(2), section, 'chalk');
  assert.deepEqual([card.english.fallback, card.english.text], [true, card.story]);
  ledger.commit('translation', 'later-english', {revision: 3, id: 'chalk', text: 'New words.', scope: 'general'});
  ledger.commit('review', 'later-review', {revision: 4, id: 'chalk', status: 'approved'});
  assert.equal(publicCard(ledger.volume(2), section, 'chalk').english.fallback, true);
  assert.match(proof(ledger.volume(2)), /中文原文回退/u);
});

test('image-bound guides block a text-only layout at proof and release time', t => {
  const ledger = desk(t);
  ledger.commit('translation', 'photo-english', {...translation({scope: 'image'}), revision: 0});
  ledger.commit('review', 'photo-reviewed', {revision: 1, id: 'steps', status: 'approved'});
  assert.equal(ledger.commit('layout', 'steps-to-text', {revision: 2, area: section,
    picks: [{id: 'steps', mode: 'text'}]}).revision, 3);
  const state = ledger.proof();
  assert.deepEqual(state.sections.map(row => [row.id, row.state, row.reason]),
    [['stands', 'blocked', 'translation_mismatch'], ['loop', 'ready', null], ['lights', 'ready', null]]);
  const compared = ledger.proof(section);
  assert.deepEqual(compared.blocked, ['steps']);
  assert.equal(compared.draft[0].mismatch, true);
  assert.throws(() => ledger.commit('publish', 'blocked-issue', {revision: 3, name: '不应签发'}),
    error => error.code === 'translation_mismatch' && error.details.cards[0].id === 'steps');
  assert.equal(ledger.bibliography().length, 1);
  ledger.commit('translation', 'steps-general-now', {...translation({scope: 'general'}), revision: 3});
  ledger.commit('review', 'steps-general-reviewed', {revision: 4, id: 'steps', status: 'approved'});
  assert.equal(ledger.proof().ready, true);
  assert.equal(ledger.commit('publish', 'fixed-issue', {revision: 5, name: '改排后'}).volume.version, 2);
  assert.equal(publicCard(ledger.volume(2), section, 'steps').english.fallback, false);
});

test('review-only changes can issue a new edition even when the layout is untouched', t => {
  const ledger = desk(t);
  const saved = ledger.commit('translation', 'review-pending', {...translation({id: 'north-gate', scope: 'image'}), revision: 0});
  assert.equal(saved.revision, 1);
  ledger.commit('review', 'review-approve', {revision: 1, id: 'north-gate', status: 'approved'});
  const first = ledger.commit('publish', 'review-publish', {revision: 2, name: '审校刊'});
  assert.equal(first.volume.version, 2);
  assert.deepEqual(first.volume.sections[0].count, 1);
  assert.deepEqual(ledger.draft().slots, {stands: [{id: 'north-gate', mode: 'image'}],
    loop: [{id: 'rounds', mode: 'image'}], lights: [{id: 'dusk', mode: 'image'}]});
  ledger.commit('review', 'review-again', {revision: 2, id: 'north-gate', status: 'pending'});
  const second = ledger.commit('publish', 'review-publish-again', {revision: 3, name: '撤回刊'});
  assert.equal(second.volume.version, 3);
  assert.equal(publicCard(ledger.volume(3), section, 'north-gate').english.fallback, true);
  assert.equal(publicCard(ledger.volume(2), section, 'north-gate').english.fallback, false);
});

test('parallel layout and review keep both writes and reject a silent overwrite', t => {
  const ledger = desk(t);
  ledger.commit('translation', 'parallel-save', {...translation(), revision: 0});
  const saved = ledger.draft();
  assert.equal(saved.revision, 1);
  const layout = ledger.commit('layout', 'parallel-layout', {revision: 1, area: section,
    picks: [{id: 'steps', mode: 'image'}, {id: 'chalk', mode: 'text'}]});
  assert.equal(layout.revision, 2);
  assert.throws(() => ledger.commit('review', 'parallel-review', {revision: 1, id: 'steps', status: 'approved'}),
    error => error.code === 'stale_draft' && error.details.revision === 2);
  const merged = ledger.commit('review', 'parallel-review', {revision: 2, id: 'steps', status: 'approved'});
  assert.equal(merged.revision, 3);
  const state = ledger.draft();
  assert.deepEqual(state.slots[section].map(item => [item.id, item.mode]), [['steps', 'image'], ['chalk', 'text']]);
  assert.equal(state.translations.steps.status, 'approved');
});

test('translation input is validated and cannot be attached to unknown or unlicensed cards', t => {
  const ledger = desk(t);
  const errors = [
    [{id: 'steps', text: '', scope: 'general'}, 'bad_input', 422],
    [{id: 'steps', text: 'Fine.', scope: 'nowhere'}, 'bad_translation', 422],
    [{id: 'missing', text: 'Fine.', scope: 'general'}, 'missing_letter', 404],
    [{id: 'chalk', text: 'Photo only.', scope: 'image'}, 'translation_scope', 409],
  ];
  for (const [body, code, status] of errors) {
    assert.throws(() => ledger.commit('translation', 'bad-english', {...body, revision: 0}),
      error => error.code === code && error.status === status);
    assert.equal(ledger.draft().revision, 0);
  }
  assert.throws(() => ledger.commit('review', 'review-missing', {revision: 0, id: 'steps', status: 'approved'}),
    {code: 'missing_translation'});
  const letter = ledger.commit('contribute', 'translated-letter', submission({english: 'A bell in the wind.'}));
  assert.equal(ledger.draft().translations[letter.letter].status, 'pending');
  assert.equal(ledger.draft().translations[letter.letter].scope, 'general');
  assert.equal(ledger.catalogue(section).entries.find(row => row.id === letter.letter).translation.status, 'pending');
  assert.equal(ledger.catalogue(section).entries.find(row => row.id === letter.letter).translation.text, undefined);
  assert.equal(ledger.draft().translations['chalk'], undefined);
});

test('every area keeps its translation status when only the review state changes', t => {
  const ledger = desk(t);
  ledger.commit('translation', 'many-saved', {revision: 0, translations: [
    {id: 'steps', text: 'Steps.', scope: 'general'},
    {id: 'stride', text: 'Strides.', scope: 'image'},
  ]});
  const reviewed = ledger.commit('review', 'many-reviewed', {revision: 1, translations: [
    {id: 'steps', status: 'approved'},
    {id: 'stride', status: 'approved'},
  ]});
  assert.deepEqual(reviewed.translations.map(item => [item.id, item.translation.status]),
    [['steps', 'approved'], ['stride', 'approved']]);
  assert.equal(ledger.proof().ready, true);
  assert.equal(areas.length, ledger.proof().sections.length);
});
