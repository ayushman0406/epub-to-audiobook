import { describe, expect, it } from 'vitest';
import type { Block, Book, Chapter } from '../../src/lib/book/types';
import { planParts, speechBlocksForChapter } from '../../src/lib/plan/parts';

const heading = (text: string): Block => ({ kind: 'heading', text });
const paragraph = (text: string): Block => ({ kind: 'paragraph', text });
const sceneBreak: Block = { kind: 'sceneBreak' };
const chapter = (title: string, ...blocks: Block[]): Chapter => ({ title, matter: false, blocks });
const book = (...chapters: Chapter[]): Book => ({ source: 'epub', title: 'A Book', author: 'A Writer', language: 'en', chapters });

/** A sentence of `count` words. */
const sentence = (count: number) => `It ${'was '.repeat(count - 2)}cold.`;
const words = (text: string) => text.split(' ').length;

describe('speechBlocksForChapter', () => {
  const rain = paragraph('It rained.');
  const spoken = (title: string, ...blocks: Block[]) => speechBlocksForChapter(chapter(title, ...blocks)).map((block) => block.text);
  const pauses = (...blocks: Block[]) => speechBlocksForChapter(chapter('One', ...blocks)).map((block) => block.pauseAfter);

  describe('says the title once', () => {
    it.each<[string, string, Block[], string[]]>([
      ['that the book doesn’t print', 'Prologue', [], ['Prologue']],
      ['that is also a heading', 'Chapter One', [heading('Chapter One')], ['Chapter One']],
      ['printed in two headings', 'Chapter One: The Beginning', [heading('Chapter One'), heading('The Beginning')], ['Chapter One: The Beginning']],
      ['printed in three headings', 'Part One, Chapter Two: The Sea', [heading('Part One'), heading('Chapter Two'), heading('The Sea')], ['Part One, Chapter Two: The Sea']],
      ['that a heading says with more', 'The Beginning', [heading('Chapter One: The Beginning')], ['Chapter One: The Beginning']],
      ['printed as a paragraph', 'Chapter 1', [paragraph('CHAPTER 1')], ['Chapter 1']],
      ['with its number written another way', 'Chapter 1', [heading('CHAPTER I.')], ['Chapter 1']],
      ['that two headings say with more', '1. The Boy', [heading('Chapter One'), heading('The Boy')], ['Chapter One', 'The Boy']],
      ['after the heading of a part', 'Chapter One', [heading('Part I'), heading('Chapter One')], ['Part 1', 'Chapter One']],
    ])('%s', (_, title, blocks, expected) => {
      expect(spoken(title, ...blocks, rain)).toEqual([...expected, 'It rained.']);
    });
  });

  it('keeps text that only looks like the title', () => {
    expect(spoken('Nothing', paragraph('No.'), rain)).toEqual(['Nothing', 'No.', 'It rained.']);
    expect(spoken('The Storm', rain, rain, rain, paragraph('The storm.'))).toHaveLength(5);
    expect(spoken('The Storm', paragraph(sentence(30)), paragraph('The storm.'))).toHaveLength(3);
    expect(spoken('The Storm', sceneBreak, rain, paragraph('The storm.'))).toHaveLength(3);
    expect(spoken('1', heading('Chapter 1'), paragraph('One day it rained.'))).toEqual(['Chapter 1', 'One day it rained.']);
    expect(spoken('1', paragraph('One day it rained.'))).toEqual(['1', 'One day it rained.']);
  });

  it('takes a title of hundreds of digits', () => {
    expect(spoken('9'.repeat(400), rain)).toEqual(['9'.repeat(400), 'It rained.']);
  });

  it('pauses longer after a heading than after a paragraph, and longest at the end', () => {
    expect(pauses(heading('First'), rain, rain)).toEqual([0.9, 0.9, 0.55, 2.2]);
  });

  it('pauses at a scene break, but not for one at the start or a second in a row', () => {
    expect(pauses(sceneBreak, rain, sceneBreak, sceneBreak, rain, sceneBreak)).toEqual([0.9, 1.2, 2.2]);
  });

  it('leaves out blocks with nothing to say', () => {
    expect(spoken('One', paragraph('😀'), rain)).toEqual(['One', 'It rained.']);
  });
});

describe('planParts', () => {
  const long = chapter('One', ...Array.from({ length: 100 }, () => paragraph(sentence(50))));

  it('leaves out unticked chapters, and numbers the others', () => {
    const { parts, chapters } = planParts(book(chapter('A', paragraph('First.')), chapter('B', paragraph('Second.')), chapter('C', paragraph('Third.'))), [true, false, true], 0.9);
    expect(parts.map((part) => [part.index, part.chapter, part.blocks.map((block) => block.text)])).toEqual([[0, 0, ['A', 'First.']], [1, 1, ['C', 'Third.']]]);
    expect(chapters).toEqual([{ title: 'A', firstPart: 0, partCount: 1 }, { title: 'C', firstPart: 1, partCount: 1 }]);
  });

  it('makes a short first part, then parts of two to four minutes', () => {
    const { parts } = planParts(book(long), [true], 0.9);
    expect(parts[0]!.words).toBeGreaterThan(100);
    expect(parts[0]!.words).toBeLessThanOrEqual(174);
    for (const part of parts.slice(1, -1)) {
      expect(part.words).toBeGreaterThanOrEqual(280);
      expect(part.words).toBeLessThanOrEqual(559);
    }
    expect(parts.slice(1, -1).map((part) => part.words)).toContain(400);
  });

  it('keeps parts short until there is a minute to listen to', () => {
    const { parts } = planParts(book(chapter('Part One'), long), [true, true], 0.9);
    expect(parts.slice(0, 3).map((part) => part.words)).toEqual([2, 151, 400]);
  });

  it('holds more words in a part at a higher speed', () => {
    expect(planParts(book(long), [true], 1.25).parts[0]!.words).toBe(201);
  });

  it('passes the target rather than leave a part under two minutes', () => {
    const { parts } = planParts(book(chapter('One', ...[170, 170, 80, 172, 100].map((count) => paragraph(sentence(count))))), [true], 0.9);
    expect(parts.map((part) => part.words)).toEqual([171, 422, 100]);
  });

  it('never puts two chapters in one part', () => {
    const { parts, chapters } = planParts(book(long, chapter('Two', paragraph('Short.')), long), [true, true, true], 0.9);
    expect(parts.map((part) => part.index)).toEqual(parts.map((_, i) => i));
    expect(chapters.map((planned) => planned.title)).toEqual(['One', 'Two', 'One']);
    chapters.forEach((planned, i) => {
      expect(parts.filter((part) => part.chapter === i).map((part) => part.index))
        .toEqual(Array.from({ length: planned.partCount }, (_, k) => planned.firstPart + k));
    });
    expect(parts[chapters[2]!.firstPart]!.words).toBeGreaterThan(280);
  });

  it.each([
    [30, [150, 150, 150, 150, 150, 150]],
    [29, [174, 174, 174, 174, 174]],
  ])('cuts a long paragraph at the ends of its sentences, of %d words each', (size, expected) => {
    const text = Array.from({ length: 30 }, () => sentence(size)).join(' ');
    const { parts } = planParts(book(chapter('One', paragraph(text))), [true], 0.9);
    const pieces = parts.flatMap((part) => part.blocks).slice(1);
    expect(pieces.map((piece) => words(piece.text))).toEqual(expected);
    expect(pieces.map((piece) => piece.text).join(' ')).toBe(text);
    expect(pieces.map((piece) => piece.pauseAfter)).toEqual([...expected.slice(1).map(() => 0.32), 2.2]);
  });

  describe('cuts a sentence that is too long for a part', () => {
    const piecesOf = (text: string) => {
      const { parts } = planParts(book(chapter('One', paragraph(text))), [true], 0.9);
      expect(Math.max(...parts.map((part) => part.words))).toBeLessThanOrEqual(559);
      const pieces = parts.flatMap((part) => part.blocks).slice(1);
      expect(pieces.length).toBeGreaterThan(1);
      expect(Math.max(...pieces.map((piece) => words(piece.text)))).toBeLessThanOrEqual(174);
      return pieces;
    };

    it.each([
      ['semicolons', 'it was wet, and cold, and dark; '],
      ['dashes', 'it was wet, and cold, and dark—'],
      ['commas', 'it was wet and cold and dark, '],
    ])('after %s', (_, clause) => {
      const text = `${clause.repeat(80)}then dry.`;
      const pieces = piecesOf(text);
      expect(pieces.map((piece) => piece.text).join(clause.endsWith(' ') ? ' ' : '')).toBe(text);
      for (const piece of pieces.slice(0, -1)) {
        expect(piece.text.endsWith(clause.trim())).toBe(true);
        expect(piece.pauseAfter).toBe(0.18);
      }
    });

    it('between words, when it has no punctuation', () => {
      const text = `It was cold. ${'and '.repeat(400)}so on.`;
      expect(piecesOf(text).map((piece) => piece.text).join(' ')).toBe(text);
    });
  });

  it('counts words and characters', () => {
    const { parts } = planParts(book(chapter('One', paragraph('It rained all day.'))), [true], 0.9);
    expect(parts).toEqual([{
      index: 0, chapter: 0, words: 5, chars: 21,
      blocks: [{ text: 'One', pauseAfter: 0.9 }, { text: 'It rained all day.', pauseAfter: 2.2 }],
    }]);
  });

  it('leaves out a chapter with nothing to say', () => {
    expect(planParts(book(chapter('', paragraph('😀')), chapter('Two')), [true, true], 0.9).chapters).toEqual([{ title: 'Two', firstPart: 0, partCount: 1 }]);
  });
});
