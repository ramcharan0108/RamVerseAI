import { Children, isValidElement, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Info,
  Lightbulb,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'import', 'export', 'from', 'default',
  'async', 'await', 'try', 'catch', 'finally', 'throw', 'if', 'else', 'for', 'while',
  'switch', 'case', 'break', 'continue', 'new', 'class', 'extends', 'interface', 'type',
  'enum', 'true', 'false', 'null', 'undefined', 'def', 'lambda', 'None', 'True',
  'False', 'SELECT', 'FROM', 'WHERE', 'INSERT', 'UPDATE', 'DELETE', 'JOIN', 'CREATE', 'TABLE',
  'npm', 'git', 'node', 'curl', 'cd', 'docker', 'public', 'private', 'static', 'void',
]);

function highlightCodeLine(line: string): ReactNode[] {
  const regex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'text-slate-200';
    if (token.startsWith('//') || token.startsWith('#')) {
      cls = 'text-slate-500 italic';
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      cls = 'text-emerald-300';
    } else if (/^\d/.test(token)) {
      cls = 'text-amber-300';
    } else if (KEYWORDS.has(token)) {
      cls = 'text-sky-300 font-medium';
    } else if (/^[A-Z]/.test(token)) {
      cls = 'text-violet-300';
    }
    nodes.push(
      <span key={`${match.index}-${token}`} className={cls}>
        {token}
      </span>
    );
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const lines = code.replace(/\n$/, '').split('\n');

  return (
    <div className="my-3 rounded-xl overflow-hidden bg-[#030814] border border-slate-800/90 shadow-lg">
      <div className="px-3.5 py-2 flex items-center justify-between bg-slate-900/75 border-b border-slate-800/80">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
          <Terminal className="w-3 h-3 text-sky-400/80" />
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <div className="p-3.5 overflow-x-auto font-mono text-[12.5px] leading-[1.65]">
        <pre>
          <code>
            {lines.map((line, idx) => (
              <div key={idx} className="whitespace-pre">
                {highlightCodeLine(line)}
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}

const CALLOUT_STYLES: Record<
  string,
  { label: string; icon: typeof Info; box: string; title: string }
> = {
  NOTE: {
    label: 'Note',
    icon: Info,
    box: 'bg-sky-500/[0.08] border-sky-400/30',
    title: 'text-sky-300',
  },
  TIP: {
    label: 'Tip',
    icon: Lightbulb,
    box: 'bg-emerald-500/[0.08] border-emerald-400/30',
    title: 'text-emerald-300',
  },
  IMPORTANT: {
    label: 'Important',
    icon: ShieldAlert,
    box: 'bg-violet-500/[0.09] border-violet-400/30',
    title: 'text-violet-300',
  },
  WARNING: {
    label: 'Warning',
    icon: AlertTriangle,
    box: 'bg-amber-500/[0.09] border-amber-400/35',
    title: 'text-amber-300',
  },
  CAUTION: {
    label: 'Caution',
    icon: AlertTriangle,
    box: 'bg-rose-500/[0.09] border-rose-400/35',
    title: 'text-rose-300',
  },
};

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

export function MarkdownRenderer({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  return (
    <div className="nova-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1] || ''} code={text} />;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          pre({ children }) {
            return <>{children}</>;
          },
          blockquote({ children }) {
            const raw = extractText(children).trim();
            const calloutMatch = raw.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*([\s\S]*)$/i);
            if (calloutMatch) {
              const kind = calloutMatch[1].toUpperCase();
              const style = CALLOUT_STYLES[kind];
              const Icon = style.icon;
              const bodyNodes = Children.toArray(children).map((child, idx) => {
                if (idx === 0 && isValidElement<{ children?: ReactNode }>(child)) {
                  const stripped = extractText(child.props.children).replace(
                    /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i,
                    ''
                  );
                  return stripped ? <p key="callout-head">{stripped}</p> : null;
                }
                return child;
              });
              return (
                <div className={`my-3 rounded-xl border p-3.5 ${style.box}`}>
                  <div className={`flex items-center gap-1.5 text-xs font-semibold mb-1.5 ${style.title}`}>
                    <Icon className="w-3.5 h-3.5" />
                    {style.label}
                  </div>
                  <div className="text-[13.5px] text-slate-200 leading-relaxed">{bodyNodes}</div>
                </div>
              );
            }
            return <blockquote>{children}</blockquote>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
      {streaming && <span className="rv-streaming-caret" aria-hidden="true" />}
    </div>
  );
}
