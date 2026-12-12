import { afterEach, describe, expect, it, vi } from 'vitest';
import { SupabaseClient } from '../src/supabase/supabase-client';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SupabaseClient', () => {
  it('explains that a missing RPC needs the database migrations', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = new SupabaseClient('https://supabase.example', 'anon-key');

    await expect(client.rpcJson('candidate_building_conflicts', {}))
      .rejects.toThrow('Supabase RPC candidate_building_conflicts was not found. Apply the latest database migrations.');
  });
});
