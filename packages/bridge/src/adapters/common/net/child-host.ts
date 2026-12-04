/**
 * Where the child services listen: loopback only. Clients reach them through the bridge's HTTP
 * port, which checks Host and Origin for them like for the API
 * (docs/implementation/decisions.md#the-bridge-is-the-single-way-in).
 */
export const CHILD_HOST = '127.0.0.1';
