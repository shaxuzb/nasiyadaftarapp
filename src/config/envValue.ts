/**
 * A .env line pasted from a list keeps its separators: `ID=abc.com,` ends with
 * a real comma, and Google then rejects the client ID. No value we read starts
 * or ends with a comma or a space, so both ends are cleaned; the middle is kept.
 */
export function cleanEnvValue(value: string | undefined): string | undefined {
  return value?.replace(/^[\s,]+|[\s,]+$/g, "") || undefined;
}
