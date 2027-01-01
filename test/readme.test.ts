import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const TS_BLOCK_RE = /```ts\n([\s\S]*?)```/g;

/** Names that an example uses and its neighbours on the page explain. */
const CONTEXT: Record<string, string> = {
  createI10Adapter: 'import { createI10Adapter } from "../src/index.js";',
  i10: 'declare const i10: import("../src/index.js").I10Adapter;',
  chat: 'declare const chat: import("chat").Chat;',
  thread: 'declare const thread: import("chat").Thread;',
  getI10ApiKey: "declare function getI10ApiKey(): Promise<string>;",
  verifyProxyToken:
    "declare function verifyProxyToken(request: Request): boolean;",
};

function readmeModules(): Map<string, string> {
  const readme = readFileSync(join(ROOT, "README.md"), "utf-8");
  return new Map(
    [...readme.matchAll(TS_BLOCK_RE)].map(([, code], index) => {
      const source = code.replaceAll(
        "@i10/chat-sdk-adapter",
        "../src/index.js"
      );
      const context = Object.entries(CONTEXT)
        .filter(
          ([name]) =>
            new RegExp(`\\b${name}\\b`).test(source) &&
            !new RegExp(`(const|import \\{) ${name}\\b`).test(source)
        )
        .map(([, declaration]) => declaration);
      return [
        join(ROOT, "test", `readme-${index + 1}.ts`),
        [source, ...context, "export {};"].join("\n"),
      ];
    })
  );
}

it("has examples that compile", () => {
  const modules = readmeModules();
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    types: ["node"],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.getCurrentDirectory = () => ROOT;
  host.fileExists = (path) => modules.has(path) || fileExists(path);
  host.getSourceFile = (path, languageVersion, ...rest) => {
    const source = modules.get(path);
    return source === undefined
      ? getSourceFile(path, languageVersion, ...rest)
      : ts.createSourceFile(path, source, languageVersion);
  };

  const program = ts.createProgram([...modules.keys()], options, host);
  const problems = ts
    .getPreEmitDiagnostics(program)
    .map(
      ({ file, messageText }) =>
        `${file?.fileName}: ${ts.flattenDiagnosticMessageText(messageText, " ")}`
    );

  expect(modules.size).toBeGreaterThan(8);
  expect(problems).toEqual([]);
}, 60_000);
