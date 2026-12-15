import ReactMarkdown, { type Components } from "react-markdown";

/**
 * Safe markdown renderer. react-markdown never renders raw HTML (it is shown as text) and its
 * default URL transform strips `javascript:` and similar schemes, so user descriptions cannot
 * inject script. Links always open in a new tab with `noopener`.
 */
const components: Components = {
  h1: ({ children }) => <h1 className="mt-3 mb-2 text-base font-bold text-slate-100">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-3 mb-2 text-sm font-bold text-slate-100">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-2 mb-1 text-sm font-semibold text-slate-100">{children}</h3>,
  p: ({ children }) => <p className="mb-2 text-sm leading-relaxed text-slate-200">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc pl-5 text-sm text-slate-200">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal pl-5 text-sm text-slate-200">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-slate-600 pl-3 text-sm text-slate-400">{children}</blockquote>
  ),
  code: ({ children }) => (
    <code className="rounded bg-slate-800 px-1 py-0.5 font-mono text-xs text-sky-200">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="mb-2 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs">{children}</pre>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="text-sky-400 underline hover:text-sky-300"
    >
      {children}
    </a>
  ),
};

export function Markdown({ children }: { children: string }) {
  return <ReactMarkdown components={components}>{children}</ReactMarkdown>;
}
