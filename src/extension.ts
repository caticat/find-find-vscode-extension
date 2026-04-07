import * as vscode from 'vscode';
import { InputViewProvider } from './inputViewProvider';

export function activate(context: vscode.ExtensionContext) {
    const inputProvider = new InputViewProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('findFind.inputView', inputProvider)
    );
}

export function deactivate() {}
