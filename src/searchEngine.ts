import * as vscode from 'vscode';
import { SearchRow, SearchResult, MatchItem } from './types';

/** 将 SearchRow 配置转换为 RegExp */
export function buildRegex(row: Pick<SearchRow, 'query' | 'caseSensitive' | 'wholeWord' | 'useRegex'>): RegExp {
    let pattern = row.useRegex
        ? row.query
        : row.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (row.wholeWord) {
        pattern = `\\b${pattern}\\b`;
    }
    const flags = row.caseSensitive ? 'g' : 'gi';
    try {
        return new RegExp(pattern, flags);
    } catch {
        return /(?!)/g;  // 不匹配任何内容
    }
}

/** 对一组 MatchItem 应用单行查找规则，返回过滤后的结果（附带 ranges） */
export function applyRow(items: MatchItem[], row: SearchRow): MatchItem[] {
    const re = buildRegex(row);
    const result: MatchItem[] = [];
    for (const item of items) {
        re.lastIndex = 0;
        const ranges: [number, number][] = [];
        let m: RegExpExecArray | null;
        while ((m = re.exec(item.content)) !== null) {
            ranges.push([m.index, m.index + m[0].length]);
        }
        const matched = ranges.length > 0;
        if (row.direction === 'include' && matched) {
            result.push({ ...item, ranges });
        } else if (row.direction === 'exclude' && !matched) {
            result.push({ ...item, ranges: [] });
        }
    }
    return result;
}

/** 将文件文本拆分为 MatchItem 数组（每行一项，ranges 为空） */
function textToItems(text: string): MatchItem[] {
    const lines = text.split('\n');
    // 过滤末尾空行（文件末尾换行符导致）
    if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
    }
    return lines.map((content, i) => ({
        line: i + 1,
        content,
        ranges: []
    }));
}

/** 执行完整的查找链，返回 SearchResult[] */
export async function runSearchChain(
    rows: SearchRow[],
    scope: 'workspace' | 'file',
    maxResults: number
): Promise<{ results: SearchResult[]; truncated: boolean }> {
    const validRows = rows.filter(r => r.query.trim() !== '');
    if (validRows.length === 0) { return { results: [], truncated: false }; }

    // 收集候选文件
    let uris: vscode.Uri[];
    if (scope === 'file') {
        const editor = vscode.window.activeTextEditor;
        if (!editor) { return { results: [], truncated: false }; }
        uris = [editor.document.uri];
    } else {
        uris = await vscode.workspace.findFiles('**/*', '{**/node_modules/**,**/.git/**}');
    }

    const allResults: SearchResult[] = [];
    let total = 0;
    let truncated = false;

    for (const uri of uris) {
        let doc: vscode.TextDocument;
        try {
            doc = await vscode.workspace.openTextDocument(uri);
        } catch {
            continue;
        }
        const text = doc.getText();

        // 用第一个有效 row 的结果作为初始集
        let items = applyRow(textToItems(text), { ...validRows[0], combinator: 'AND' });

        for (let i = 1; i < validRows.length; i++) {
            const row = validRows[i];
            if (row.combinator === 'AND') {
                items = applyRow(items, row);
            } else {
                // OR：独立搜索后合并去重（按行号）
                const orItems = applyRow(textToItems(text), { ...row, combinator: 'AND' });
                const lineSet = new Set(items.map(x => x.line));
                for (const it of orItems) {
                    if (!lineSet.has(it.line)) {
                        items.push(it);
                        lineSet.add(it.line);
                    }
                }
                items.sort((a, b) => a.line - b.line);
            }
        }

        if (items.length > 0) {
            const remaining = maxResults - total;
            const sliced = items.slice(0, remaining);
            allResults.push({ filePath: uri.fsPath, matches: sliced });
            total += sliced.length;
            if (total >= maxResults) { truncated = true; break; }
        }
    }

    return { results: allResults, truncated };
}
