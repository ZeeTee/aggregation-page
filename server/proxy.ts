/**
 * 反向代理：把工具箱子路径下的请求转发到本机服务。
 *
 * 当前挂载：
 *   `/tools/sequoia-x/app/*` → `http://127.0.0.1:8787/*`（A 股看板，uvicorn）
 *   `/deai/*`               → `http://127.0.0.1:8000/*`（wxcloud-django-tools）
 *
 * 好处：后端服务与门户同源（CSP / Cookie / 相对路径都成立），也不必把内部端口
 * 暴露到公网。只做流式转发，不改写响应体（各服务已按各自前缀配置相对路径）。
 */

import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { IncomingHttpHeaders, IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';

export const PROXY_PREFIX = '/tools/sequoia-x/app';
export const DEAI_PROXY_PREFIX = '/deai';

/** 该路径是否需要转发（前缀精确匹配或带子路径）。 */
export function isProxiedPath(pathname: string, prefix: string = PROXY_PREFIX): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

interface UnavailablePage {
  title: string;
  hint: string;
  /** 后端是 JSON API 时返回统一错误信封，而不是 HTML */
  json?: boolean;
}

const DEFAULT_UNAVAILABLE: UnavailablePage = {
  title: '看板服务未启动',
  hint:
    'cd /root/Financial-assistant/Sequoia-X\n' +
    '.venv/bin/uvicorn sequoia_x.web.app:app --host 127.0.0.1 --port 8787',
};

/** 逐跳头不能透传。 */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function filterHeaders(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const out: OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!HOP_BY_HOP.has(key.toLowerCase()) && value !== undefined) out[key] = value;
  }
  return out;
}

export function createProxy(
  target: string,
  prefix: string = PROXY_PREFIX,
  unavailable: UnavailablePage = DEFAULT_UNAVAILABLE,
) {
  const base = new URL(target);
  const doRequest = base.protocol === 'https:' ? httpsRequest : httpRequest;

  return function proxy(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const rest = url.pathname.slice(prefix.length) || '/';
    const path = (rest.startsWith('/') ? rest : `/${rest}`) + url.search;

    return new Promise<void>((resolve) => {
      const upstream = doRequest(
        {
          protocol: base.protocol,
          hostname: base.hostname,
          port: base.port || (base.protocol === 'https:' ? 443 : 80),
          method: req.method,
          path,
          headers: { ...filterHeaders(req.headers), host: base.host },
        },
        (up) => {
          res.writeHead(up.statusCode ?? 502, filterHeaders(up.headers));
          up.pipe(res);
          up.on('end', resolve);
          up.on('error', () => {
            res.destroy();
            resolve();
          });
        },
      );

      upstream.on('error', (error: NodeJS.ErrnoException) => {
        if (!res.headersSent) {
          if (unavailable.json === true) {
            res.writeHead(502, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(
              JSON.stringify({
                ok: false,
                error: {
                  code: 'UPSTREAM_UNAVAILABLE',
                  message: unavailable.title,
                  detail: error.code ?? error.message,
                },
              }),
            );
          } else {
            res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              `<!doctype html><meta charset="utf-8"><title>${unavailable.title}</title>` +
                '<body style="font:15px/1.7 system-ui;padding:40px;background:#0f1115;color:#e6e9ef">' +
                `<h2>${unavailable.title}</h2><p>先启动它：</p>` +
                '<pre style="background:#161a22;padding:12px;border-radius:8px;overflow:auto">' +
                `${unavailable.hint}</pre>` +
                `<p style="color:#8b93a7">错误：${error.code ?? error.message}</p></body>`,
            );
          }
        } else {
          res.destroy();
        }
        resolve();
      });

      req.pipe(upstream);
    });
  };
}
