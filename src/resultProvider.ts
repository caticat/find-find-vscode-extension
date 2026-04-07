import * as vscode from 'vscode';
import * as path from 'path';
import { SearchResult, MatchItem } from './types';

export type ResultNode = FileNode | LineNode | StatusNode;

export class FileNode extends vscode.TreeItem {
    constructor(public readonly result: SearchResult) {
        super(
            path.basename(result.filePath),
            vscode.TreeItemCollapsibleState.Collapsed
        );
        this.description = path.dirname(result.filePath);
        this.tooltip = result.filePath;
        this.contextValue = 'file';
        this.iconPath = new vscode.ThemeIcon('file');
        // badge: match count
        this.description = `(${result.matches.length})  ${this.description}`;
    }
}

export class LineNode extends vscode.TreeItem {
    constructor(
        public readonly filePath: string,
        public readonly match: MatchItem
    ) {
        super(`${String(match.line).padStart(5)}  │ ${match.content.trim()}`, vscode.TreeItemCollapsibleState.None);
        this.command = {
            command: 'findFind.openMatch',
            title: 'Open Match',
            arguments: [filePath, match.line - 1]  // line is 1-based, convert to 0-based
        };
        this.contextValue = 'line';
    }
}

export class StatusNode extends vscode.TreeItem {
    constructor(message: string) {
        super(message, vscode.TreeItemCollapsibleState.None);
        this.contextValue = 'status';
    }
}

export class ResultProvider implements vscode.TreeDataProvider<ResultNode> {
    private _onDidChangeTreeData = new vscode.EventEmitter<ResultNode | undefined | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private results: SearchResult[] = [];
    private statusMessage: string = '';
    private loading: boolean = false;
    private truncated: boolean = false;
    private maxResults: number = 1000;

    setLoading(loading: boolean) {
        this.loading = loading;
        this._onDidChangeTreeData.fire();
    }

    setResults(results: SearchResult[], truncated: boolean, maxResults: number) {
        this.results = results;
        this.truncated = truncated;
        this.maxResults = maxResults;
        this.loading = false;

        const total = results.reduce((s, r) => s + r.matches.length, 0);
        if (total === 0) {
            this.statusMessage = '无匹配结果';
        } else {
            this.statusMessage = `找到 ${total} 处匹配，共 ${results.length} 个文件`;
            if (truncated) {
                this.statusMessage += `（已截断，仅显示前 ${maxResults} 条，可在设置中调整上限）`;
            }
        }
        this._onDidChangeTreeData.fire();
    }

    clear() {
        this.results = [];
        this.statusMessage = '';
        this.loading = false;
        this.truncated = false;
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: ResultNode): vscode.TreeItem {
        return element;
    }

    getChildren(element?: ResultNode): ResultNode[] {
        if (this.loading) {
            return [new StatusNode('搜索中...')];
        }
        if (!element) {
            // root
            const nodes: ResultNode[] = [];
            if (this.statusMessage) {
                nodes.push(new StatusNode(this.statusMessage));
            }
            for (const r of this.results) {
                nodes.push(new FileNode(r));
            }
            return nodes;
        }
        if (element instanceof FileNode) {
            return element.result.matches.map(m => new LineNode(element.result.filePath, m));
        }
        return [];
    }
}
