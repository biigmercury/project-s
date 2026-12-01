import { Fragment, type ReactNode } from "react";

/**
 * Renders WhatsApp formatting the way customers see it: *bold*, _italic_,
 * ~strikethrough~ and links. Builds React nodes (never HTML strings), so
 * message text can't inject markup.
 */
const TOKEN = /(https?:\/\/[^\s]+)|\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~/g;

function format(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const key = `${keyPrefix}-${index++}`;
    const [, url, bold, italic, strike] = match;
    if (url) {
      // Keep trailing punctuation out of the link.
      const clean = url.replace(/[.,;:!?)]+$/, "");
      out.push(
        <a key={key} href={clean} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
          {clean}
        </a>,
      );
      if (clean.length < url.length) out.push(url.slice(clean.length));
    } else if (bold !== undefined) out.push(<strong key={key} className="font-semibold">{format(bold, key)}</strong>);
    else if (italic !== undefined) out.push(<em key={key}>{format(italic, key)}</em>);
    else if (strike !== undefined) out.push(<s key={key}>{format(strike, key)}</s>);
    last = start + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function WhatsAppText({ text }: { text: string }) {
  return <Fragment>{format(text, "wa")}</Fragment>;
}
