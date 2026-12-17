import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { parseInline } from "@/lib/builder/inline";
import type { Block, BuiltDocument } from "@/lib/builder/types";

// Built-in PDF fonts only cover Windows-1252; swap the few symbols outside it.
// The PDF engine drops leading spaces; keep code indentation with non-breaking spaces.
const keepIndent = (s: string) => s.replace(/^ +/gm, (m) => "\u00a0".repeat(m.length));
const safe = (s: string) => s.replace(/↳ ?/g, "- ").replace(/→/g, "->").replace(/≤/g, "<=").replace(/›/g, ">");

const C = { purple: "#8E17BF", ink: "#232323", text: "#333333", muted: "#7b8794", border: "#E4E7EB", bg: "#F5F7FA", code: "#212121" };

const st = StyleSheet.create({
  page: { paddingTop: 70, paddingBottom: 48, paddingHorizontal: 44, fontFamily: "Helvetica", fontSize: 9.5, color: C.text, lineHeight: 1.4 },
  band: { position: "absolute", top: 0, left: 0, right: 0, height: 44, backgroundColor: "#000", flexDirection: "row", alignItems: "center", paddingHorizontal: 44 },
  logo: { width: 84, height: 20 },
  bandText: { color: "#fff", fontSize: 9, marginLeft: 12, paddingLeft: 12, borderLeft: "1pt solid #555" },
  footer: { position: "absolute", bottom: 22, left: 44, right: 44, fontSize: 7.5, color: C.muted },
  kicker: { fontSize: 8.5, color: C.purple, fontFamily: "Helvetica-Bold", marginBottom: 4, textTransform: "uppercase" },
  title: { fontSize: 22, fontFamily: "Helvetica-Bold", color: C.ink, marginBottom: 12 },
  h2: { fontSize: 14, fontFamily: "Helvetica-Bold", color: C.ink, marginTop: 16, marginBottom: 2, paddingBottom: 3, borderBottom: `1pt solid ${C.border}` },
  source: { fontSize: 7.5, color: C.muted, marginBottom: 6 },
  h3: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: C.ink, marginTop: 9, marginBottom: 3 },
  p: { marginBottom: 5 },
  li: { flexDirection: "row", marginBottom: 3 },
  liMark: { width: 14, color: C.purple },
  liText: { flex: 1 },
  table: { marginVertical: 5, borderTop: `1pt solid ${C.border}`, borderLeft: `1pt solid ${C.border}` },
  tr: { flexDirection: "row" },
  th: { backgroundColor: C.bg, fontFamily: "Helvetica-Bold", padding: 4, borderRight: `1pt solid ${C.border}`, borderBottom: `1pt solid ${C.border}`, fontSize: 8.5 },
  td: { padding: 4, borderRight: `1pt solid ${C.border}`, borderBottom: `1pt solid ${C.border}`, fontSize: 8.5 },
  codeWrap: { marginVertical: 5 },
  codeTitle: { fontSize: 8, fontFamily: "Helvetica-Bold", color: C.ink, marginBottom: 2 },
  code: { fontFamily: "Courier", fontSize: 7.5, backgroundColor: C.code, color: "#F5F7FA", padding: 7, borderRadius: 3 },
  inlineCode: { fontFamily: "Courier", fontSize: 8.5, color: "#5b0f7c" },
  link: { color: C.purple, textDecoration: "none" },
  callout: { marginVertical: 6, padding: 7, borderLeft: `3pt solid ${C.purple}`, backgroundColor: C.bg },
  calloutWarn: { marginVertical: 6, padding: 7, borderLeft: "3pt solid #A8272C", backgroundColor: "#fdf0f0" },
  calloutTitle: { fontFamily: "Helvetica-Bold", color: C.ink, marginBottom: 2 },
  summaryRow: { flexDirection: "row", borderBottom: `1pt solid ${C.border}`, paddingVertical: 4 },
  summaryLabel: { width: "28%", fontFamily: "Helvetica-Bold", color: C.ink },
  summaryValue: { width: "72%" },
});

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(safe(text)).map((s, i) =>
        s.code ? (
          <Text key={i} style={st.inlineCode}>
            {s.text}
          </Text>
        ) : s.bold ? (
          <Text key={i} style={{ fontFamily: "Helvetica-Bold" }}>
            {s.text}
          </Text>
        ) : s.href ? (
          <Link key={i} src={s.href} style={st.link}>
            {s.text}
          </Link>
        ) : (
          <Text key={i}>{s.text}</Text>
        ),
      )}
    </>
  );
}

/** Small blocks that can sit unbroken with the section heading. */
const keepWithHeading = (b: Block | undefined) => !!b && (b.type === "p" || b.type === "h3" || b.type === "callout");

function PdfBlock({ b }: { b: Block }) {
  switch (b.type) {
    case "p":
      return (
        <Text style={st.p}>
          <Inline text={b.text} />
        </Text>
      );
    case "h3":
      return (
        <Text style={st.h3} minPresenceAhead={36}>
          {safe(b.text)}
        </Text>
      );
    case "bullets":
    case "steps":
      return (
        <View style={{ marginBottom: 4 }}>
          {b.items.map((t, i) => (
            <View key={i} style={st.li} wrap={false}>
              <Text style={st.liMark}>{b.type === "steps" ? `${i + 1}.` : "•"}</Text>
              <Text style={st.liText}>
                <Inline text={t} />
              </Text>
            </View>
          ))}
        </View>
      );
    case "table": {
      const w = b.widths ?? b.head.map(() => 100 / b.head.length);
      return (
        <View style={st.table}>
          <View style={st.tr} fixed={false} wrap={false}>
            {b.head.map((h, i) => (
              <Text key={i} style={[st.th, { width: `${w[i]}%` }]}>
                {safe(h)}
              </Text>
            ))}
          </View>
          {b.rows.map((r, i) => (
            <View key={i} style={st.tr} wrap={false}>
              {r.map((c, j) => (
                <Text key={j} style={[st.td, { width: `${w[j]}%` }]}>
                  <Inline text={c} />
                </Text>
              ))}
            </View>
          ))}
        </View>
      );
    }
    case "code":
      return (
        <View style={st.codeWrap} wrap={false}>
          {b.title && <Text style={st.codeTitle}>{safe(b.title)}</Text>}
          <Text style={st.code}>{keepIndent(safe(b.text))}</Text>
        </View>
      );
    case "callout":
      return (
        <View style={b.tone === "warn" ? st.calloutWarn : st.callout} wrap={false}>
          <Text style={st.calloutTitle}>{safe(b.title)}</Text>
          <Text>
            <Inline text={b.text} />
          </Text>
        </View>
      );
  }
}

export function PdfDocument({ doc, logoSrc }: { doc: BuiltDocument; logoSrc: string }) {
  return (
    <Document title={doc.title} author="Yardstik" subject={doc.levelTitle} creator="Yardstik Integration Builder">
      <Page size="LETTER" style={st.page}>
        <View style={st.band} fixed>
          <Image src={logoSrc} style={st.logo} />
          <Text style={st.bandText}>Integration plan · {doc.levelLabel}</Text>
        </View>
        <View style={st.footer} fixed>
          <Text>Generated {doc.generatedOn} from Yardstik's implementation guides and API reference. Confirm details with your Yardstik contact. Not legal advice.</Text>
        </View>

        <Text style={st.kicker}>{safe(doc.levelTitle)}</Text>
        <Text style={st.title}>{safe(doc.title)}</Text>
        <View style={{ marginBottom: 8 }}>
          {doc.summary.map((s) => (
            <View key={s.label} style={st.summaryRow}>
              <Text style={st.summaryLabel}>{s.label}</Text>
              <Text style={st.summaryValue}>
                <Inline text={s.value} />
              </Text>
            </View>
          ))}
        </View>
        {doc.warnings.map((w) => (
          <View key={w.title} style={st.calloutWarn} wrap={false}>
            <Text style={st.calloutTitle}>{safe(w.title)}</Text>
            <Text>{safe(w.text)}</Text>
          </View>
        ))}

        {doc.sections.map((s) => (
          <View key={s.id}>
            {/* Keep the heading on the same page as the start of its content. */}
            <View wrap={false}>
              <Text style={st.h2}>{safe(s.title)}</Text>
              {s.source ? <Text style={st.source}>Source: {safe(s.source)}</Text> : null}
              {keepWithHeading(s.blocks[0]) && <PdfBlock b={s.blocks[0]} />}
            </View>
            {s.blocks.slice(keepWithHeading(s.blocks[0]) ? 1 : 0).map((b, i) => (
              <PdfBlock key={i} b={b} />
            ))}
          </View>
        ))}
      </Page>
    </Document>
  );
}
