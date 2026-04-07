# Task 3 - SearchEngine 搜索引擎核心

## Todo 列表

- [x] Step 1: 创建 src/test/suite/ 目录并写入测试文件 searchEngine.test.ts
- [x] Step 2: 实现 src/searchEngine.ts
- [x] Step 3: 创建 src/test/runTest.ts 和 src/test/suite/index.ts
- [x] Step 4: 安装必要的 npm 依赖（mocha、@types/mocha、glob）
- [x] Step 5: 编译确认无报错（npm run compile）
- [x] Step 6: git commit

## Review

### 完成内容

1. **src/searchEngine.ts** — 实现了三个核心函数：
   - `buildRegex(row)`: 将查找配置转换为 RegExp，支持普通文本转义、大小写敏感、全词匹配、正则模式。
   - `applyRow(items, row)`: 对 MatchItem 数组执行单行过滤，支持 include/exclude 方向，并填充匹配的 ranges。
   - `runSearchChain(rows, scope, maxResults)`: 完整搜索链，支持 workspace/file 范围，AND/OR 组合器，最大结果数截断。

2. **src/test/suite/searchEngine.test.ts** — 针对 buildRegex 和 applyRow 的单元测试（8个测试用例）。

3. **src/test/runTest.ts** — 测试运行入口，使用 @vscode/test-electron。

4. **src/test/suite/index.ts** — Mocha 测试套件索引，使用 glob 扫描测试文件。

### 修复的问题

- `src/test/suite/index.ts` 中 Mocha 导入方式需从 `import * as Mocha` 改为 `import Mocha`（默认导入），因为 tsconfig 中 `esModuleInterop: true` 且 `@types/mocha` 的类型定义只允许默认导入方式构造 `new Mocha()`。

### 编译结果

`npm run compile` 无报错，4个文件正常编译。

### 依赖变化

新增 devDependencies: `mocha`, `@types/mocha`, `glob`
