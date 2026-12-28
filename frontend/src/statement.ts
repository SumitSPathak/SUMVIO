export type Entry = {
  reference: string;
  type: string;
  amount: string;
  balanceAfter: string;
  createdAt: string;
};
export function rows(entries: Entry[]) {
  return [
    ['Date UTC', 'Reference', 'Type', 'Amount INR', 'Balance INR'],
    ...entries.map((t) => [t.createdAt, t.reference, t.type, t.amount, t.balanceAfter]),
  ];
}
export function csv(entries: Entry[]) {
  return rows(entries)
    .map((r) => r.map((v) => '"' + (/^[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"').join(','))
    .join('\r\n');
}
export async function download(account: string, entries: Entry[], format: 'csv' | 'pdf', receipt = false) {
  let blob = new Blob([csv(entries)], { type: 'text/csv' });
  if (format === 'pdf') {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const lines = rows(entries);
    for (let i = 1; i <= Math.max(1, entries.length); i += 38) {
      const page = doc.addPage([820, 600]);
      page.drawText(
        'SUMVIO   /   Educational simulation    ' +
          account +
          '    /    ' +
          (receipt ? 'Receipt' : 'Statement'),
        { x: 24, y: 560, size: 15 },
      );
      [lines[0], ...lines.slice(i, i + 38)].forEach((line, j) =>
        line.forEach((cell, k) =>
          page.drawText(cell, { x: [24, 165, 400, 510, 665][k], y: 530 - j * 13, size: 9 }),
        ),
      );
    }
    blob = new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (receipt ? entries[0].reference : account) + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
