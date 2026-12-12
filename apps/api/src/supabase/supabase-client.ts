// Calls Supabase RPCs with the anon key only. Browsers never see this key's requests.
import { UpstreamError } from '../http/errors.js';

const TIMEOUT_MS = 10_000;

export class SupabaseClient {
  constructor(private readonly url: string, private readonly anonKey: string) {}

  async rpc(name: string, payload: unknown, accept = 'application/json'): Promise<Response> {
    const res = await fetch(`${this.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${this.anonKey}`,
        'Content-Type': 'application/json',
        Accept: accept,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`Supabase RPC ${name} failed:`, res.status);
      const message = res.status === 404
        ? `Supabase RPC ${name} was not found. Apply the latest database migrations.`
        : `Supabase RPC ${name} failed with HTTP ${res.status}.`;
      throw new UpstreamError(message);
    }
    return res;
  }

  async rpcJson<T>(name: string, payload: unknown): Promise<T> {
    return (await (await this.rpc(name, payload)).json()) as T;
  }
}
