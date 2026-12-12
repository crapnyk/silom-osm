// A small router: method + path pattern ("/v1/designs/:id") -> handler. Routes are
// registered by feature modules, so adding an endpoint never touches the others.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJson } from './http.js';

export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  params: Record<string, string>;
  body(): Promise<unknown>;
}

export type Handler = (ctx: RequestContext) => Promise<void> | void;

interface Route { method: string; pattern: RegExp; keys: string[]; handler: Handler }

export class Router {
  private readonly routes: Route[] = [];

  get(path: string, handler: Handler): this { return this.add('GET', path, handler); }
  post(path: string, handler: Handler): this { return this.add('POST', path, handler); }

  private add(method: string, path: string, handler: Handler): this {
    const keys: string[] = [];
    const source = path.replace(/:([a-zA-Z]+)/g, (_, key: string) => {
      keys.push(key);
      return '([^/]+)';
    });
    this.routes.push({ method, pattern: new RegExp(`^${source}$`), keys, handler });
    return this;
  }

  /** Runs the matching handler; false when no route matches. */
  async handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    for (const route of this.routes) {
      if (route.method !== req.method) continue;
      const m = route.pattern.exec(url.pathname);
      if (!m) continue;
      const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      await route.handler({ req, res, url, params, body: () => readJson(req) });
      return true;
    }
    return false;
  }
}
