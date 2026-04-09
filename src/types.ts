/** 单行查找配置 */
export interface SearchRow {
    /** 查找关键词或正则字符串 */
    query: string;
    /** 正向=保留匹配，反向=排除匹配 */
    direction: 'include' | 'exclude';
    /** AND=在上级结果中过滤，OR=独立搜索后合并（第一行固定为 AND） */
    combinator: 'AND' | 'OR';
    /** 大小写敏感 */
    caseSensitive: boolean;
    /** 全词匹配 */
    wholeWord: boolean;
    /** 正则表达式模式 */
    useRegex: boolean;
}

/** 单个匹配行 */
export interface MatchItem {
    /** 1-based 行号 */
    line: number;
    /** 整行文本内容 */
    content: string;
    /** 匹配的字符范围 [start, end]（字符索引，用于高亮） */
    ranges: [number, number][];
}

/** 单个文件的搜索结果 */
export interface SearchResult {
    filePath: string;
    matches: MatchItem[];
}

/** Webview → Extension 消息 */
export type WebviewMessage =
    | { type: 'search'; rows: SearchRow[]; scope: 'workspace' | 'file'; fileFilter: string }
    | { type: 'openFile'; filePath: string; line: number };
