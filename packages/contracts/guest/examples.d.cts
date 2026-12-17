interface GuestExample {
  path: string;
  request: Record<string, unknown>;
  response: unknown;
  error: { status: number; code: string; message: string };
  forbiddenRequest: Record<string, unknown>;
  forbiddenResponse: Record<string, unknown>;
}
declare const examples: Record<string, GuestExample>;
export = examples;
