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
    if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
    }
    return lines.map((content, i) => ({
        line: i + 1,
        content,
        ranges: []
    }));
}

/**
 * 用并发文件读取搜索第一层（或 OR 层的独立搜索）。
 * 所有文件并发读取，比串行快很多。
 */
export async function searchFiles(
    row: SearchRow,
    scope: 'workspace' | 'file',
    maxResults: number
): Promise<SearchResult[]> {
    let uris: vscode.Uri[];
    if (scope === 'file') {
        const editor = vscode.window.activeTextEditor;
        if (!editor) { return []; }
        uris = [editor.document.uri];
    } else {
        uris = await vscode.workspace.findFiles('**/*', '{**/node_modules/**,**/.git/**}');
    }

    // 并发读取所有文件
    const fileResults = await Promise.all(
        uris.map(async (uri): Promise<SearchResult | null> => {
            let doc: vscode.TextDocument;
            try {
                doc = await vscode.workspace.openTextDocument(uri);
            } catch {
                return null;
            }
            const items = applyRow(textToItems(doc.getText()), row);
            if (items.length === 0) { return null; }
            return { filePath: uri.fsPath, matches: items };
        })
    );

    const results: SearchResult[] = [];
    let total = 0;
    for (const r of fileResults) {
        if (!r) { continue; }
        const remaining = maxResults - total;
        if (remaining <= 0) { break; }
        const sliced = r.matches.slice(0, remaining);
        results.push({ filePath: r.filePath, matches: sliced });
        total += sliced.length;
    }
    return results;
}

/**
 * 在已有 SearchResult[] 上做内存过滤（AND 层）。
 * 速度极快，无 IO。
 */
export function filterResults(results: SearchResult[], row: SearchRow): SearchResult[] {
    const out: SearchResult[] = [];
    for (const file of results) {
        const kept = applyRow(file.matches, row);
        if (kept.length > 0) {
            out.push({ filePath: file.filePath, matches: kept });
        }
    }
    return out;
}

/**
 * 合并两个 SearchResult[]（OR 操作），按文件+行号去重，行号排序。
 */
export function mergeResults(a: SearchResult[], b: SearchResult[]): SearchResult[] {
    const fileMap = new Map<string, Map<number, MatchItem>>();

    for (const file of a) {
        const lineMap = new Map<number, MatchItem>();
        for (const item of file.matches) { lineMap.set(item.line, item); }
        fileMap.set(file.filePath, lineMap);
    }
    for (const file of b) {
        if (!fileMap.has(file.filePath)) { fileMap.set(file.filePath, new Map()); }
        const lineMap = fileMap.get(file.filePath)!;
        for (const item of file.matches) {
            if (!lineMap.has(item.line)) { lineMap.set(item.line, item); }
        }
    }

    const out: SearchResult[] = [];
    for (const [filePath, lineMap] of fileMap) {
        const matches = Array.from(lineMap.values()).sort((x, y) => x.line - y.line);
        out.push({ filePath, matches });
    }
    return out;
}
