import DOMPurify from 'dompurify';

export interface SanitizedEmailResult {
  srcDoc: string;
  blockedRemoteResources: number;
}

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    return ALLOWED_LINK_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function isRemoteImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) return false;
  return (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('//')
  );
}

function stripCssUrls(styleValue: string): { value: string; strippedCount: number } {
  let strippedCount = 0;
  const cleaned = styleValue.replace(/url\s*\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, _quote, url) => {
    if (isRemoteImageUrl(String(url))) {
      strippedCount += 1;
      return 'none';
    }
    const lower = String(url).trim().toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
      return 'none';
    }
    return match;
  });
  return { value: cleaned, strippedCount };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function linkifyPlainText(text: string): string {
  const escaped = escapeHtml(text);
  return escaped.replace(
    /(https?:\/\/[^\s<>"')]+)/gi,
    (match) => `<a href="${match}" target="_blank" rel="noopener noreferrer nofollow">${match}</a>`
  );
}

function sanitizeRawHtml(rawHtml: string, allowRemoteImages: boolean): { html: string; blockedCount: number } {
  let blockedCount = 0;
  const sanitizer = DOMPurify(window);

  sanitizer.addHook('afterSanitizeAttributes', (node) => {
    const tag = node.tagName ? node.tagName.toLowerCase() : '';

    // Validate hyperlinks
    if (tag === 'a' && node.hasAttribute('href')) {
      const href = node.getAttribute('href') || '';
      if (!isSafeExternalUrl(href)) {
        node.removeAttribute('href');
      } else {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer nofollow');
      }
    }

    // Handle <img> tags
    if (tag === 'img') {
      const src = node.getAttribute('src') || '';
      const hasSrcset = node.hasAttribute('srcset');

      if (!allowRemoteImages) {
        if (src && isRemoteImageUrl(src)) {
          blockedCount += 1;
          node.setAttribute('data-blocked-img', 'true');
          node.removeAttribute('src');
          if (!node.getAttribute('alt')) {
            node.setAttribute('alt', 'Imagen remota bloqueada');
          }
          node.setAttribute(
            'style',
            'display:inline-flex;align-items:center;border:1px dashed #94a3b8;padding:4px 8px;border-radius:6px;font-size:12px;color:#64748b;background:rgba(148,163,184,0.1);max-width:100%;height:auto;'
          );
        } else if (src && !src.toLowerCase().startsWith('data:image/')) {
          node.removeAttribute('src');
        }
        if (hasSrcset) {
          blockedCount += 1;
          node.removeAttribute('srcset');
        }
      } else {
        if (src && !isRemoteImageUrl(src) && !src.toLowerCase().startsWith('data:image/')) {
          node.removeAttribute('src');
        }
        node.setAttribute('referrerpolicy', 'no-referrer');
        node.setAttribute('loading', 'lazy');
      }
    }

    // Handle HTML background attributes on tables/cells/etc.
    if (node.hasAttribute('background')) {
      const bg = node.getAttribute('background') || '';
      if (!allowRemoteImages && isRemoteImageUrl(bg)) {
        blockedCount += 1;
        node.removeAttribute('background');
      } else if (!isRemoteImageUrl(bg)) {
        node.removeAttribute('background');
      }
    }

    // Strip remote url(...) in inline styles when blocked
    if (node.hasAttribute('style')) {
      const styleVal = node.getAttribute('style') || '';
      if (!allowRemoteImages) {
        const res = stripCssUrls(styleVal);
        if (res.strippedCount > 0) {
          blockedCount += res.strippedCount;
          node.setAttribute('style', res.value);
        }
      }
      // Prevent CSS positioning tricks that break out of flow
      const cleanedFlow = (node.getAttribute('style') || '').replace(
        /position\s*:\s*(fixed|sticky)/gi,
        'position:static'
      );
      node.setAttribute('style', cleanedFlow);
    }

    // Remove meta/form/action attributes if any slipped through
    if (node.hasAttribute('formaction')) {
      node.removeAttribute('formaction');
    }
  });

  const cleanHtml = sanitizer.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'frame',
      'frameset',
      'object',
      'embed',
      'applet',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'option',
      'meta',
      'link',
      'base',
      'svg',
      'math',
      'video',
      'audio',
      'source',
      'track',
      'canvas',
    ],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'onsubmit',
      'onchange',
      'onkeydown',
      'onkeyup',
      'onanimationstart',
      'ontransitionend',
      'autofocus',
      'ping',
      'xlink:href',
    ],
    ALLOW_DATA_ATTR: false,
  });

  sanitizer.removeAllHooks();

  return { html: cleanHtml, blockedCount };
}

export function buildSafeEmailSrcDoc(options: {
  htmlBody: string | null;
  textBody: string | null;
  allowRemoteImages: boolean;
  isDark: boolean;
}): SanitizedEmailResult {
  const { htmlBody, textBody, allowRemoteImages, isDark } = options;

  let bodyContent = '';
  let blockedRemoteResources = 0;

  if (htmlBody && htmlBody.trim().length > 0) {
    const sanitized = sanitizeRawHtml(htmlBody, allowRemoteImages);
    bodyContent = sanitized.html;
    blockedRemoteResources = sanitized.blockedCount;
  } else if (textBody && textBody.trim().length > 0) {
    bodyContent = `<pre style="white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:14px;line-height:1.65;margin:0;">${linkifyPlainText(textBody)}</pre>`;
  } else {
    bodyContent = `<p style="opacity:0.65;font-size:14px;margin:0;">Este mensaje no contiene cuerpo de texto.</p>`;
  }

  const csp = allowRemoteImages
    ? "default-src 'none'; img-src https: http: data: blob:; style-src 'unsafe-inline'; font-src 'none'; script-src 'none'; form-action 'none'; base-uri 'none';"
    : "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src 'none'; script-src 'none'; form-action 'none'; base-uri 'none';";

  const bg = isDark ? '#111827' : '#ffffff';
  const fg = isDark ? '#e2e8f0' : '#1e293b';
  const linkColor = isDark ? '#60a5fa' : '#1d4ed8';
  const borderColor = isDark ? '#334155' : '#cbd5e1';

  const srcDoc = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <style>
    :root { color-scheme: ${isDark ? 'dark' : 'light'}; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 16px 20px 28px;
      background: ${bg};
      color: ${fg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      font-size: 14.5px;
      line-height: 1.6;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    a {
      color: ${linkColor};
      text-decoration: underline;
    }
    img {
      max-width: 100%;
      height: auto;
    }
    table {
      max-width: 100% !important;
      border-collapse: collapse;
    }
    blockquote {
      margin: 12px 0;
      padding: 4px 12px;
      border-left: 2px solid ${borderColor};
      opacity: 0.82;
    }
    pre, code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
    }
    hr {
      border: 0;
      border-top: 1px solid ${borderColor};
      margin: 16px 0;
    }
  </style>
</head>
<body>${bodyContent}</body>
</html>`;

  return { srcDoc, blockedRemoteResources };
}
