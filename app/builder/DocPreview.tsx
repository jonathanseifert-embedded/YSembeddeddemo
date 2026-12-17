import { parseInline } from "@/lib/builder/inline";
import type { Block, BuiltDocument } from "@/lib/builder/types";

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((s, i) =>
        s.code ? (
          <code key={i}>{s.text}</code>
        ) : s.bold ? (
          <strong key={i}>{s.text}</strong>
        ) : s.href ? (
          <a key={i} href={s.href} target="_blank" rel="noopener noreferrer">
            {s.text}
          </a>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.type) {
    case "p":
      return (
        <p>
          <Inline text={b.text} />
        </p>
      );
    case "h3":
      return <h3>{b.text}</h3>;
    case "bullets":
      return (
        <ul>
          {b.items.map((t, i) => (
            <li key={i}>
              <Inline text={t} />
            </li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol>
          {b.items.map((t, i) => (
            <li key={i}>
              <Inline text={t} />
            </li>
          ))}
        </ol>
      );
    case "table":
      return (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                {b.head.map((h, i) => (
                  <th key={i} style={b.widths ? { width: `${b.widths[i]}%` } : undefined}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>
                      <Inline text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "code":
      return (
        <div className="codeblock">
          {b.title && <div className="codetitle">{b.title}</div>}
          <pre>
            <code>{b.text}</code>
          </pre>
        </div>
      );
    case "callout":
      return (
        <div className={`callout ${b.tone}`}>
          <strong>{b.title}</strong>
          <div>
            <Inline text={b.text} />
          </div>
        </div>
      );
  }
}

export function DocPreview({ doc }: { doc: BuiltDocument }) {
  return (
    <article className="doc md">
      <div className="doc-kicker">Yardstik integration plan · {doc.levelTitle}</div>
      <h1>{doc.title}</h1>
      <table className="summary">
        <tbody>
          {doc.summary.map((s) => (
            <tr key={s.label}>
              <th>{s.label}</th>
              <td>{s.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {doc.warnings.map((w) => (
        <div key={w.title} className="callout warn">
          <strong>{w.title}</strong>
          <div>{w.text}</div>
        </div>
      ))}
      {doc.sections.map((s) => (
        <section key={s.id} id={`doc-${s.id}`}>
          <h2>{s.title}</h2>
          {s.source && <div className="source">Source: {s.source}</div>}
          {s.blocks.map((b, i) => (
            <BlockView key={i} b={b} />
          ))}
        </section>
      ))}
      <p className="doc-foot">
        Generated {doc.generatedOn} from Yardstik's implementation guides and API reference. Confirm details with your
        Yardstik contact. Not legal advice.
      </p>
    </article>
  );
}
