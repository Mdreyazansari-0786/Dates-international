const TABLES: Record<string, { head: string[]; rows: string[][]; note: string }> = {
  men: {
    head: ['Size', 'Chest (in)', 'Waist (in)', 'Length (in)'],
    rows: [['S', '36–38', '30–32', '27'], ['M', '38–40', '32–34', '28'], ['L', '40–42', '34–36', '29'], ['XL', '42–44', '36–38', '30'], ['XXL', '44–46', '38–40', '31']],
    note: 'Jeans and trousers use waist sizes (28–36). Measure around your natural waist.',
  },
  women: {
    head: ['Size', 'Bust (in)', 'Waist (in)', 'Hip (in)'],
    rows: [['XS', '31–32', '24–25', '34–35'], ['S', '33–34', '26–27', '36–37'], ['M', '35–36', '28–29', '38–39'], ['L', '37–39', '30–32', '40–42'], ['XL', '40–42', '33–35', '43–45']],
    note: 'Jeans use waist sizes (26–34). Between sizes? Size down for a closer fit.',
  },
  kids: {
    head: ['Size', 'Height (cm)', 'Chest (cm)', 'Age'],
    rows: [['2-3Y', '92–98', '52–54', '2–3 years'], ['4-5Y', '104–110', '56–58', '4–5 years'], ['6-7Y', '116–122', '60–63', '6–7 years'], ['8-9Y', '128–134', '64–67', '8–9 years'], ['10-11Y', '140–146', '68–71', '10–11 years'], ['12-13Y', '152–158', '72–76', '12–13 years']],
    note: 'Kids sizes allow a little room to grow.',
  },
};

export function SizeGuide({ gender }: { gender?: string }) {
  const keys = gender && TABLES[gender] ? [gender] : Object.keys(TABLES);
  return (
    <div className="space-y-10">
      {keys.map((k) => {
        const t = TABLES[k];
        return (
          <section key={k}>
            {keys.length > 1 && <h2 className="display mb-4 text-2xl capitalize">{k}</h2>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-[14px]">
                <thead><tr className="border-b border-ink">{t.head.map((h) => <th key={h} scope="col" className="py-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.18em]">{h}</th>)}</tr></thead>
                <tbody>{t.rows.map((r) => <tr key={r[0]} className="border-b border-line">{r.map((c, i) => i === 0 ? <th key={i} scope="row" className="py-3 pr-4 font-medium">{c}</th> : <td key={i} className="py-3 pr-4">{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
            <p className="mt-3 text-[13px] text-smoke">{t.note}</p>
          </section>
        );
      })}
      <p className="text-[13px] text-smoke">How to measure: keep the tape level and snug but not tight. Chest — around the fullest part. Waist — around your natural waistline. Hip — around the fullest part of your hips.</p>
    </div>
  );
}
