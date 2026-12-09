/**
 * The bridge log (docs/usage/operations.md#logging). One instance per log prefix. It lives in the
 * domain because the out-port and the `Bridge` in-port both name it and ports may not import each
 * other.
 */
export interface Logger {
  error(message: string): void;
  warn(message: string): void;
  info(message: string): void;
  debug(message: string): void;
}
