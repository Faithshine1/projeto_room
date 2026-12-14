import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import ts from 'typescript';

export const configTestes = {
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`.
  plugins: [
    tsconfigPaths(),
    {
      name: 'metadados-typescript-nest',
      enforce: 'pre' as const,
      transform(source: string, id: string) {
        if (!id.endsWith('.ts') || id.includes('/node_modules/') || !source.includes('@')) return;

        // O Nest e o Mongoose precisam dos metadados emitidos pelo TypeScript nos decorators.
        const { outputText, sourceMapText } = ts.transpileModule(source, {
          fileName: id,
          compilerOptions: {
            target: ts.ScriptTarget.ES2023,
            module: ts.ModuleKind.ESNext,
            experimentalDecorators: true,
            emitDecoratorMetadata: true,
            sourceMap: true,
          },
        });
        return { code: outputText, map: sourceMapText };
      },
    },
  ],
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
};

export default defineConfig(configTestes);
