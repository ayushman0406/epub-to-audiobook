export type Rule = [pattern: RegExp, spoken: string | ((...match: string[]) => string)];

export const apply = (text: string, rules: Rule[]) =>
  rules.reduce((result, [pattern, spoken]) => result.replace(pattern, spoken as string), text);

export const re = (source: string, flags = 'gu') => new RegExp(source, flags);

/** Words that often start a sentence and never follow "St." or an initial as part of a name. */
export const STARTERS = `(?:${[
  'A', 'After', 'All', 'Although', 'An', 'And', 'Another', 'Are', 'As', 'At', 'Because', 'Before', 'But', 'By', 'Did', 'Do', 'Each', 'Even', 'Every',
  'For', 'From', 'Had', 'Has', 'Have', 'He', 'Her', 'Here', 'His', 'How', 'However', 'I', 'If', 'In', 'Is', 'It', 'Its', 'Just', 'Many', 'Meanwhile',
  'Most', 'My', 'No', 'Nobody', 'Nor', 'Not', 'Nothing', 'Now', 'On', 'Once', 'One', 'Only', 'Or', 'Our', 'Perhaps', 'She', 'Since', 'So', 'Some',
  'Still', 'Such', 'That', 'The', 'Their', 'Then', 'There', 'These', 'They', 'This', 'Those', 'Though', 'Through', 'To', 'Under', 'Until', 'Was',
  'We', 'Were', 'What', 'When', 'Where', 'Which', 'While', 'Who', 'Why', 'With', 'Yes', 'Yet', 'You', 'Your',
].join('|')})\\b`;

/** Comes after a full stop that ends a sentence, and not only an abbreviation. */
export const END = `(?=["')\\]]*(?:\\s*$|\\s+["'(]*${STARTERS}))`;
export const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';
