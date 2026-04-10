import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as os from 'os';
import * as nodePath from 'path';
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

/** 获取 VSCode 内置 rg 二进制路径 */
function getRgPath(): string {
    const ext = os.platform() === 'win32' ? '.exe' : '';
    return nodePath.join(
        vscode.env.appRoot,
        'node_modules',
        '@vscode',
        'ripgrep',
        'bin',
        `rg${ext}`
    );
}

/**
 * 用 VSCode 内置 ripgrep 执行第一层搜索，支持 include 和 exclude 方向。
 * exclude 时加 --invert-match（-v），rg 直接输出不含该词的行。
 */
export async function searchWithRipgrep(
    row: SearchRow,
    scope: 'workspace' | 'file',
    fileFilter: string = '',
    maxMatches: number = 0
): Promise<SearchResult[]> {
    // 确定搜索根目录或文件
    let searchPath: string;
    if (scope === 'file') {
        const editor = vscode.window.activeTextEditor;
        if (!editor) { return []; }
        searchPath = editor.document.uri.fsPath;
    } else {
        const folders = vscode.workspace.workspaceFolders;
        if (!folders || folders.length === 0) { return []; }
        searchPath = folders[0].uri.fsPath;
    }

    const rgPath = getRgPath();
    const args: string[] = [
        '--json',
        '--glob', '!node_modules/',
        '--glob', '!.git/',
    ];
    if (fileFilter) { args.push('--glob', fileFilter); }
    if (!row.useRegex) { args.push('-F'); }
    if (!row.caseSensitive) { args.push('-i'); }
    if (row.wholeWord) { args.push('-w'); }
    if (row.direction === 'exclude') { args.push('-v'); }
    args.push('--', row.query, searchPath);

    return new Promise<SearchResult[]>((resolve) => {
        let buffer = '';
        const fileMap = new Map<string, MatchItem[]>();
        let totalMatches = 0;

        const proc = cp.spawn(rgPath, args, { stdio: ['ignore', 'pipe', 'ignore'] });

        proc.stdout.on('data', (chunk: Buffer) => {
            buffer += chunk.toString('utf8');
            const lines = buffer.split('\n');
            buffer = lines.pop()!;
            for (const line of lines) {
                if (!line) { continue; }
                let obj: any;
                try { obj = JSON.parse(line); } catch { continue; }
                if (obj.type !== 'match') { continue; }
                const data = obj.data;
                const filePath: string = data.path.text;
                const lineNum: number = data.line_number;
                const content: string = (data.lines.text as string).replace(/\r?\n$/, '');
                const ranges: [number, number][] = (data.submatches as any[]).map(
                    (sm: any) => [sm.start as number, sm.end as number]
                );
                if (!fileMap.has(filePath)) { fileMap.set(filePath, []); }
                fileMap.get(filePath)!.push({ line: lineNum, content, ranges });
                totalMatches++;
                if (maxMatches > 0 && totalMatches >= maxMatches) {
                    proc.kill();
                    break;
                }
            }
        });

        proc.on('close', () => {
            if (buffer.trim()) {
                let obj: any;
                try { obj = JSON.parse(buffer); } catch { obj = null; }
                if (obj && obj.type === 'match') {
                    const data = obj.data;
                    const filePath: string = data.path.text;
                    const lineNum: number = data.line_number;
                    const content: string = (data.lines.text as string).replace(/\r?\n$/, '');
                    const ranges: [number, number][] = (data.submatches as any[]).map(
                        (sm: any) => [sm.start as number, sm.end as number]
                    );
                    if (!fileMap.has(filePath)) { fileMap.set(filePath, []); }
                    fileMap.get(filePath)!.push({ line: lineNum, content, ranges });
                }
            }
            const results: SearchResult[] = [];
            for (const [filePath, matches] of fileMap) {
                results.push({ filePath, matches });
            }
            resolve(results);
        });

        proc.on('error', () => resolve([]));
    });
}
