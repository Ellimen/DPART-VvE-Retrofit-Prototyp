import { visibleFieldNames } from "../lib/visible-field-names";
import { Fragment, type ReactNode } from "react";
import { Lexer, type MarkedToken } from "marked";
import { finalAnswer } from "../lib/ollama-response";
type Token = ReturnType<typeof Lexer.lex>[number];

// Render parser tokens as React elements. Raw HTML and image URLs never become
// executable markup or automatic external requests.
function safeLink(href: string) {
  if (/^#[\w.-]+$/.test(href)) return href;
  try { const url = new URL(href); return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : undefined; }
  catch { return undefined; }
}

function render(tokens: Token[], depth = 0): ReactNode {
  if (depth > 20) return null;
  return tokens.map((rawToken, index) => {
    const token = rawToken as MarkedToken;
    const inline = (items: Token[]) => render(items, depth + 1);
    let node: ReactNode;
    switch (token.type) {
      case "heading": {
        const content = inline(token.tokens);
        node = token.depth <= 2 ? <h3>{content}</h3> : <h4>{content}</h4>;
        break;
      }
      case "paragraph": node = <p>{inline(token.tokens)}</p>; break;
      case "strong": node = <strong>{inline(token.tokens)}</strong>; break;
      case "em": node = <em>{inline(token.tokens)}</em>; break;
      case "del": node = <del>{inline(token.tokens)}</del>; break;
      case "codespan": node = visibleFieldNames(token.text) === token.text ? <code>{token.text}</code> : visibleFieldNames(token.text); break;
      case "code": node = <pre><code>{token.text}</code></pre>; break;
      case "blockquote": node = <blockquote>{inline(token.tokens)}</blockquote>; break;
      case "list": {
        const items = token.items.map((item, i) => <li key={i}>{item.task && <input type="checkbox" checked={Boolean(item.checked)} readOnly disabled />}{inline(item.tokens)}</li>);
        node = token.ordered ? <ol start={token.start || 1}>{items}</ol> : <ul>{items}</ul>;
        break;
      }
      case "table":
        node = <div className="table-wrap"><table><thead><tr>{token.header.map((cell, i) => <th key={i} scope="col">{inline(cell.tokens)}</th>)}</tr></thead>
          <tbody>{token.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{inline(cell.tokens)}</td>)}</tr>)}</tbody></table></div>;
        break;
      case "link": {
        const href = safeLink(token.href);
        node = href ? <a href={href} target={href.startsWith("#") ? undefined : "_blank"} rel="noopener noreferrer">{token.text === token.href ? token.text : inline(token.tokens)}</a> : inline(token.tokens);
        break;
      }
      case "image": node = <span>{token.text}</span>; break;
      case "br": node = <br />; break;
      case "hr": node = <hr />; break;
      case "space": node = null; break;
      default: node = "tokens" in token && token.tokens ? inline(token.tokens as Token[]) : "text" in token ? visibleFieldNames(String(token.text)) : visibleFieldNames(token.raw);
    }
    return <Fragment key={index}>{node}</Fragment>;
  });
}

export function ChatMarkdown({ text }: { text: string }) {
  return <div className="chat-markdown">{render(Lexer.lex(finalAnswer(text), { gfm: true }))}</div>;
}

export function UserMessage({ text }: { text: string }) {
  const preview = text.slice(0, 700);
  return text.length > 900 ? (
    <details className="long-user-message">
      <summary><span className="user-preview">{preview}…</span><span className="expand-label">Alles anzeigen</span><span className="collapse-label">Weniger anzeigen</span></summary>
      <p>{text}</p>
    </details>
  ) : <p>{text}</p>;
}
