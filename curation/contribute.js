import {randomUUID} from 'node:crypto';
import {known, text, requireRule, translationRecord} from './rules.js';

export function collect(input, at) {
  const section = known(input.area);
  requireRule(['text', 'none'].includes(input.consent), 'bad_consent', '请选择文字投稿的公开授权', 422);
  const letter = {
    id: 'letter-' + randomUUID().replaceAll('-', ''),
    area: section.id,
    title: text(input.title, '明信片题名', 48),
    story: text(input.story, '回忆正文', 220),
    nickname: text(input.nickname, '署名', 24),
    consent: input.consent,
    artwork: null,
    receivedAt: at,
  };
  const supplied = input.english ?? input.translation;
  if (supplied !== undefined && supplied !== null) {
    letter.translation = translationRecord(
      {text: supplied, scope: input.translationScope ?? input.scope}, letter, at);
  }
  return letter;
}
