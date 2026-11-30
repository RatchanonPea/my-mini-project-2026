import type { PaperSize } from '../services/print';

const SCALE = 2; // sharp enough for a printer, small enough for a phone's memory
const MM = 96 / 25.4;
/** room the printed page keeps free at the bottom for the footer (the tfoot spacer in the print styles) */
const FOOT_ROOM = Math.round(18 * MM);
/** things a page may end after, and things that should stay in one piece */
const BREAK_AFTER = 'table.grid tr, .meta, .boxes, .note, .sign, .contract > *, .contract .clause, .contract p';
const KEEP_WHOLE = 'tr, .sign, .keep, .clause';

interface PagePart {
  top: number;
  bottom: number;
  /** the column titles to print again, when the page starts in the middle of a table */
  columns: DOMRect | null;
}

/** Where each page's part of the body starts and ends, never through a row when it can be helped. */
function pageParts(body: HTMLElement, room: number): PagePart[] {
  const area = body.getBoundingClientRect();
  const stops = Array.from(body.querySelectorAll<HTMLElement>(BREAK_AFTER))
    // only what is inside the body counts: the whole document sits in a row of its own outer table
    .filter((el) => {
      const whole = el.parentElement?.closest(KEEP_WHOLE);
      return !whole || !body.contains(whole) || whole === body;
    })
    .map((el) => Math.ceil(el.getBoundingClientRect().bottom));
  const tables = Array.from(body.querySelectorAll<HTMLElement>('table.grid')).flatMap((table) => {
    const titles = table.querySelector('thead')?.getBoundingClientRect();
    return titles ? [{ titles, bottom: table.getBoundingClientRect().bottom }] : [];
  });
  const columnsAt = (y: number) => tables.find((t) => y >= t.titles.bottom - 1 && y < t.bottom - 2)?.titles ?? null;

  const parts: PagePart[] = [];
  let top = Math.floor(area.top);
  const end = Math.ceil(area.bottom);
  for (;;) {
    const columns = columnsAt(top);
    const space = room - Math.ceil(columns?.height ?? 0);
    if (end - top <= space) return [...parts, { top, bottom: end, columns }];
    const fitting = stops.filter((y) => y > top + space * 0.4 && y <= top + space);
    const bottom = fitting.length ? Math.max(...fitting) : top + space;
    parts.push({ top, bottom, columns });
    top = bottom;
  }
}

/**
 * The paper in the preview frame as an A4 PDF file, for phones where the browser cannot print. Pages are
 * pictures of what the browser itself drew, so Thai text keeps its shape; the letterhead and footer repeat.
 */
export async function paperToPdf(frame: HTMLIFrameElement, paper: PaperSize, title: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const doc = frame.contentDocument!;
  await Promise.race([
    Promise.all([doc.fonts?.ready, ...Array.from(doc.images).map((img) => img.decode().catch(() => undefined))]),
    new Promise((done) => setTimeout(done, 3000)),
  ]);

  const landscape = paper === 'a4-landscape';
  const [width, height] = landscape ? [1123, 794] : [794, 1123];
  const [mmWidth, mmHeight] = landscape ? [297, 210] : [210, 297];
  const head = doc.querySelector<HTMLElement>('table.doc > thead > tr > td')!;
  const body = doc.querySelector<HTMLElement>('table.doc > tbody > tr > td')!;
  const foot = doc.querySelector<HTMLElement>('.foot');
  const headHeight = Math.ceil(head.getBoundingClientRect().bottom);
  const footBox = foot?.getBoundingClientRect();

  const options = { scale: SCALE, backgroundColor: '#ffffff', logging: false, windowWidth: width };
  const slice = (top: number, bottom: number) => html2canvas(doc.body, {
    ...options, x: 0, y: top, width, height: bottom - top,
    ignoreElements: (el: Element) => el.classList.contains('foot'),
  });
  const letterhead = await slice(0, headHeight);
  const footer = foot ? await html2canvas(foot, options) : null;

  const pdf = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const sheet = document.createElement('canvas');
  sheet.width = width * SCALE;
  sheet.height = height * SCALE;
  const pen = sheet.getContext('2d')!;
  const parts = pageParts(body, height - headHeight - FOOT_ROOM);
  for (const [index, { top, bottom, columns }] of parts.entries()) {
    pen.fillStyle = '#ffffff';
    pen.fillRect(0, 0, sheet.width, sheet.height);
    pen.drawImage(letterhead, 0, 0);
    let y = headHeight;
    if (columns) {
      const titlesTop = Math.floor(columns.top);
      const titlesHeight = Math.ceil(columns.height);
      pen.drawImage(await slice(titlesTop, titlesTop + titlesHeight), 0, y * SCALE);
      y += titlesHeight;
    }
    pen.drawImage(await slice(top, bottom), 0, y * SCALE);
    if (footer && footBox) {
      pen.drawImage(footer, footBox.left * SCALE, (height - 7 * MM - footBox.height) * SCALE);
    }
    if (index) pdf.addPage();
    pdf.addImage(sheet.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, mmWidth, mmHeight);
  }
  const name = title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'document';
  return new File([pdf.output('blob')], `${name}.pdf`, { type: 'application/pdf' });
}

/** true where the phone's share sheet accepts a PDF (that sheet is where "Print" and "Save to Files" live) */
export function canSharePdf(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
}
