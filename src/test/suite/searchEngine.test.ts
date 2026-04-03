import * as assert from 'assert';
import { buildRegex, applyRow } from '../../searchEngine';
import { SearchRow, MatchItem } from '../../types';

suite('buildRegex', () => {
    test('普通文本转义特殊字符', () => {
        const re = buildRegex({ query: 'a.b', caseSensitive: false, wholeWord: false, useRegex: false } as SearchRow);
        assert.ok(!re.test('axb'), '应转义点号');
        assert.ok(re.test('a.b'));
    });

    test('大小写敏感', () => {
        const re = buildRegex({ query: 'Hello', caseSensitive: true, wholeWord: false, useRegex: false } as SearchRow);
        assert.ok(!re.test('hello'));
        assert.ok(re.test('Hello'));
    });

    test('全词匹配', () => {
        const re = buildRegex({ query: 'foo', caseSensitive: false, wholeWord: true, useRegex: false } as SearchRow);
        assert.ok(!re.test('foobar'));
        assert.ok(re.test('foo bar'));
    });

    test('正则模式', () => {
        const re = buildRegex({ query: 'fo+', caseSensitive: false, wholeWord: false, useRegex: true } as SearchRow);
        assert.ok(re.test('fooo'));
        assert.ok(!re.test('bar'));
    });
});

suite('applyRow', () => {
    const makeItems = (lines: string[]): MatchItem[] =>
        lines.map((content, i) => ({ line: i + 1, content, ranges: [] }));

    test('include 保留匹配行', () => {
        const row: SearchRow = { query: 'foo', direction: 'include', combinator: 'AND', caseSensitive: false, wholeWord: false, useRegex: false };
        const result = applyRow(makeItems(['foo bar', 'baz qux', 'foo baz']), row);
        assert.strictEqual(result.length, 2);
    });

    test('exclude 排除匹配行', () => {
        const row: SearchRow = { query: 'foo', direction: 'exclude', combinator: 'AND', caseSensitive: false, wholeWord: false, useRegex: false };
        const result = applyRow(makeItems(['foo bar', 'baz qux', 'foo baz']), row);
        assert.strictEqual(result.length, 1);
        assert.strictEqual(result[0].content, 'baz qux');
    });

    test('匹配时填充 ranges', () => {
        const row: SearchRow = { query: 'foo', direction: 'include', combinator: 'AND', caseSensitive: false, wholeWord: false, useRegex: false };
        const result = applyRow(makeItems(['hello foo world']), row);
        assert.deepStrictEqual(result[0].ranges, [[6, 9]]);
    });
});
