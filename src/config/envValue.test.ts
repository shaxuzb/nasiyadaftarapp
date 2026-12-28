// @ts-expect-error Standalone Node test imports TypeScript directly.
import { cleanEnvValue } from './envValue.ts';

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(`${message}: got ${String(actual)}`);
}

assertEqual(cleanEnvValue('id.example.com,'), 'id.example.com', 'trailing comma');
assertEqual(cleanEnvValue(' , id.example.com , ,\r\n'), 'id.example.com', 'mixed ends');
assertEqual(cleanEnvValue('https://a.uz/api'), 'https://a.uz/api', 'clean value is kept');
assertEqual(cleanEnvValue('a,b c'), 'a,b c', 'the middle is kept');
assertEqual(cleanEnvValue(' , '), undefined, 'only separators means not set');
assertEqual(cleanEnvValue(undefined), undefined, 'missing value');
