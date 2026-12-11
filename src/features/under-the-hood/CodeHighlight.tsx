import React from 'react';

interface CodeHighlightProps {
  code: string;
  showLineNumbers?: boolean;
  maxHeightClass?: string;
}

const KEYWORD_RE =
  /\b(import|from|export|function|async|await|const|let|return|if|else|for|of|try|catch|throw|new|interface|type|true|false|null|undefined)\b/g;

function highlightLine(line: string): React.ReactNode[] {
  const commentIdx = line.indexOf('//');
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const nodes: React.ReactNode[] = [];
  const tokenRegex =
    /('[^']*'|"[^"]*"|`[^`]*`|\b(?:import|from|export|function|async|await|const|let|return|if|else|for|of|try|catch|throw|new|interface|type|true|false|null|undefined)\b|\b\d+(?:\.\d+)?\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(codePart)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(codePart.slice(lastIndex, match.index));
    }
    const token = match[0];
    keyCounter += 1;
    if (token.startsWith("'") || token.startsWith('"') || token.startsWith('`')) {
      nodes.push(
        <span key={keyCounter} className="text-emerald-700 dark:text-emerald-300">
          {token}
        </span>
      );
    } else if (/^\d/.test(token)) {
      nodes.push(
        <span key={keyCounter} className="text-amber-700 dark:text-amber-300">
          {token}
        </span>
      );
    } else if (KEYWORD_RE.test(token)) {
      KEYWORD_RE.lastIndex = 0;
      nodes.push(
        <span key={keyCounter} className="text-[var(--nv-accent)] font-semibold">
          {token}
        </span>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < codePart.length) {
    nodes.push(codePart.slice(lastIndex));
  }

  if (commentPart) {
    nodes.push(
      <span key="comment" className="text-[var(--nv-muted)] italic">
        {commentPart}
      </span>
    );
  }

  return nodes.length > 0 ? nodes : ['\u00A0'];
}

export const CodeHighlight: React.FC<CodeHighlightProps> = ({
  code,
  showLineNumbers = true,
  maxHeightClass = 'max-h-[420px]',
}) => {
  const lines = code.split('\n');

  return (
    <div
      className={`w-full max-w-full rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] overflow-auto text-[13px] leading-relaxed font-mono ${maxHeightClass}`}
    >
      <table className="w-full min-w-max border-collapse">
        <tbody>
          {lines.map((line, idx) => (
            <tr key={idx} className="hover:bg-[var(--nv-surface)]/60">
              {showLineNumbers && (
                <td className="select-none text-right pr-3 pl-3 py-0.5 text-[11px] text-[var(--nv-muted)] border-r border-[var(--nv-border)] tabular-nums w-10">
                  {idx + 1}
                </td>
              )}
              <td className="pl-3 pr-4 py-0.5 whitespace-pre text-[var(--nv-ink)]">
                {highlightLine(line)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
