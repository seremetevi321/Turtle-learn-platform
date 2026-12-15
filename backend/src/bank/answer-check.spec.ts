import { AnswerType } from '@prisma/client';
import {
  answerTypeFromText,
  checkAnswer,
  guessAnswerType,
  parseNumber,
} from './answer-check';

describe('автопроверка ответа', () => {
  it('число: запятая, точка, минусы и дроби', () => {
    expect(checkAnswer('0,5', '0.5', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer(',5', '0.5', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('−3', '-3', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer(' 1 000 ', '1000', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('3/4', '0,75', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('0.50', '0,5', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('0,51', '0,5', AnswerType.NUMBER)).toBe(false);
    expect(checkAnswer('', '0', AnswerType.NUMBER)).toBe(false);
    expect(checkAnswer('abc', '0', AnswerType.NUMBER)).toBe(false);
  });

  it('не засчитывает переполнение, исчезающе малые значения и соседние целые', () => {
    for (const given of [
      '9'.repeat(400) + '/1',
      '1/' + '9'.repeat(400),
      '1e-400',
      '0.00000000001',
    ]) {
      expect(checkAnswer(given, '0', AnswerType.NUMBER)).toBe(false);
    }
    expect(checkAnswer('1000000001', '1000000000', AnswerType.NUMBER)).toBe(
      false,
    );
  });

  it('точно сравнивает десятичные дроби и большие целые', () => {
    expect(checkAnswer('0,3/0,1', '3', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('1e-3', '1/1000', AnswerType.NUMBER)).toBe(true);
    expect(
      checkAnswer('9007199254740993', '9007199254740992', AnswerType.NUMBER),
    ).toBe(false);
    expect(checkAnswer('0.30000000000000001', '0.3', AnswerType.NUMBER)).toBe(
      false,
    );
    expect(checkAnswer('0e99999999999', '0', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('1. 2.', '1 2', AnswerType.NUMBER_LIST)).toBe(true);
    expect(checkAnswer('1,2', '-1 2', AnswerType.NUMBER_LIST)).toBe(false);
  });

  it('несколько допустимых ответов через |', () => {
    expect(checkAnswer('-2', '3|-2', AnswerType.NUMBER)).toBe(true);
    expect(checkAnswer('4', '3|-2', AnswerType.NUMBER)).toBe(false);
  });

  it('слово: регистр, ё и кавычки не важны', () => {
    expect(checkAnswer('  Ёлка. ', 'елка', AnswerType.TEXT)).toBe(true);
    expect(checkAnswer('«Да»', 'да', AnswerType.TEXT)).toBe(true);
    expect(checkAnswer('нет', 'да', AnswerType.TEXT)).toBe(false);
  });

  it('цифры по порядку и в любом порядке', () => {
    expect(checkAnswer('1, 3, 2', '132', AnswerType.DIGITS)).toBe(true);
    expect(checkAnswer('123', '132', AnswerType.DIGITS)).toBe(false);
    expect(checkAnswer('42', '24', AnswerType.DIGITS_ANY)).toBe(true);
    expect(checkAnswer('4 2', '24', AnswerType.DIGITS_ANY)).toBe(true);
    expect(checkAnswer('4', '24', AnswerType.DIGITS_ANY)).toBe(false);
    expect(checkAnswer('0132', '0132', AnswerType.DIGITS)).toBe(true);
  });

  it('несколько чисел по порядку (информатика)', () => {
    expect(checkAnswer('12  345', '12 345', AnswerType.NUMBER_LIST)).toBe(true);
    expect(checkAnswer('12\n345', '12 345', AnswerType.NUMBER_LIST)).toBe(true);
    expect(checkAnswer('345 12', '12 345', AnswerType.NUMBER_LIST)).toBe(false);
    expect(checkAnswer('12', '12 345', AnswerType.NUMBER_LIST)).toBe(false);
  });

  it('угадывает тип ответа из таблицы', () => {
    expect(guessAnswerType('0,5')).toBe(AnswerType.NUMBER);
    expect(guessAnswerType('3|-2')).toBe(AnswerType.NUMBER);
    expect(guessAnswerType('012')).toBe(AnswerType.DIGITS);
    expect(guessAnswerType('12 345')).toBe(AnswerType.NUMBER_LIST);
    expect(guessAnswerType('ромашка')).toBe(AnswerType.TEXT);
    expect(answerTypeFromText('цифры в любом порядке')).toBe(
      AnswerType.DIGITS_ANY,
    );
    expect(answerTypeFromText('Число')).toBe(AnswerType.NUMBER);
    expect(answerTypeFromText('NUMBER_LIST')).toBe(AnswerType.NUMBER_LIST);
    expect(answerTypeFromText('')).toBeUndefined();
    expect(parseNumber('1e3')).toBe(1000);
  });
});
