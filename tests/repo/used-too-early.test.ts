// A name read before the line that gives it a value. TypeScript sees it only outside functions; inside a `map` that runs at
// once it says nothing, and on the phone the value is `undefined`: the Coach closed the app whenever its talk held
// something undone (OnePlus, 27 Dec: `did.map((d) => … w.undone)`, eight lines above `const w`).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (n === 'node_modules' || n === 'android' || n === 'ios') return [];
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !n.endsWith('.d.ts') ? [p] : [];
});

/** These call the function they are given before they return. */
const AT_ONCE = /^(map|filter|flatMap|forEach|some|every|find|findIndex|findLast|findLastIndex|reduce|reduceRight|sort|toSorted|from|replace|replaceAll|useMemo|useState|useReducer)$/;

/** Every place in these texts that reads a const, let or class too early, as "file:line name". */
function tooEarly(texts: Record<string, string>): string[] {
  const names = Object.keys(texts), options: ts.CompilerOptions = { noResolve: true, noLib: true, types: [], jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext };
  const program = ts.createProgram(names, options, {
    getSourceFile: (n, v) => (n in texts ? ts.createSourceFile(n, texts[n], v, true) : undefined),
    getDefaultLibFileName: () => '', writeFile: () => undefined, getCurrentDirectory: () => '', getCanonicalFileName: (n) => n,
    useCaseSensitiveFileNames: () => true, getNewLine: () => '\n', fileExists: (n) => n in texts, readFile: (n) => texts[n],
  });
  const checker = program.getTypeChecker(), out: string[] = [];
  const isFn = (n: ts.Node): n is ts.FunctionLikeDeclaration => ts.isFunctionLike(n);
  /** Does this function run where it stands? Handed to one of the above, or called on the spot. */
  const runsHere = (fn: ts.Node): boolean => {
    let n = fn.parent;
    while (ts.isParenthesizedExpression(n)) n = n.parent;
    if (!ts.isCallExpression(n)) return false;
    if (!n.arguments.some((a) => a === fn)) return true;
    const to = n.expression;
    return AT_ONCE.test(ts.isPropertyAccessExpression(to) ? to.name.text : ts.isIdentifier(to) ? to.text : '');
  };
  for (const name of names) {
    const file = program.getSourceFile(name)!;
    const look = (n: ts.Node): void => {
      if (ts.isIdentifier(n) && !ts.isDeclarationStatement(n.parent)) {
        const symbol = ts.isShorthandPropertyAssignment(n.parent) ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
        const made = symbol?.valueDeclaration;
        let list: ts.Node | undefined = made;
        while (list && (ts.isBindingElement(list) || ts.isObjectBindingPattern(list) || ts.isArrayBindingPattern(list) || ts.isVariableDeclaration(list))) list = list.parent;
        const blockScoped = !!made && (ts.isClassDeclaration(made) || (!!list && ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.BlockScoped) !== 0));
        if (made && blockScoped && made.getSourceFile() === file && n.getStart() < made.getStart()) {
          const inside = (f: ts.Node) => f.pos <= made.pos && f.end >= made.end;
          let f: ts.Node = n.parent, now = true;
          while (now && !inside(f)) { if (isFn(f)) now = runsHere(f); f = f.parent; }
          if (now && !ts.isTypeNode(n.parent) && !ts.isTypeQueryNode(n.parent)) out.push(`${name}:${file.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.text}`);
        }
      }
      ts.forEachChild(n, look);
    };
    look(file);
  }
  return out;
}

describe('a name is never read before it has its value', () => {
  it('sees the slip that closed the Coach, and leaves what runs later alone', () => {
    expect(tooEarly({ 'a.tsx': 'const x = [1].map((d) => <T>{w.undone}</T>);\nconst w = { undone: 1 };' })).toEqual(['a.tsx:1 w']);
    expect(tooEarly({ 'a.ts': 'const x = [1].map((d) => () => [2].map(() => w));\nconst tap = () => go(w);\nconst w = 1;' })).toEqual([]);
    expect(tooEarly({ 'a.ts': 'const f = () => { const y = [1].filter((d) => d > most); const { most } = { most: 1 }; return y; };' })).toEqual(['a.ts:1 most']);
    expect(tooEarly({ 'a.ts': 'const f = () => { const y = [1].map(({ w }) => w); const w = y; const z = [1].map(() => w); return z; };' })).toEqual([]);
  });

  it('holds everywhere in the app', () => {
    expect(tooEarly(Object.fromEntries(files('src').map((f) => [f, readFileSync(f, 'utf8')])))).toEqual([]);
  }, 30_000);
});
