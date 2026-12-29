import { readFileSync } from 'fs';
import { join } from 'path';
import PDFDocument from 'pdfkit';

/**
 * Bon de commande PDF joint au mail envoyé au client (A4 portrait, Helvetica, en-tête / pied de page / titres du
 * tableau répétés sur chaque page, code-barres EAN13 dessiné en vectoriel). Fonction pure : aucune lecture en base.
 */
export interface DonneesBonCommande {
  /** Numéro de commande ABC (15 chiffres, complété par des zéros). */
  numero: string;
  date: Date;
  dateLivraison: Date;
  promoteur: string;
  referenceClient?: string | null;
  client: {
    code: string;
    enseigne: string;
    adresse1?: string | null;
    adresse2?: string | null;
    adresse3?: string | null;
    codePostal?: string | null;
    ville?: string | null;
  };
  lignes: { code: string; designation: string; pcb: number | null; quantite: number; ean: string | null }[];
}

const MM = 72 / 25.4;
const PX = 0.75; // 1 px CSS = 0.75 pt
const A4 = { l: 595.28, h: 841.89 };
const MARGE = { g: 5 * MM, d: 5 * MM, h: 5 * MM, b: 8 * MM };
const HAUT_ENTETE = 55 * MM;
const HAUT_PIED = 10 * MM;

export const formatJour = (d: Date): string =>
  new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Paris' }).format(d);

/** Numéro de commande sur 15 chiffres. */
export const numeroSur15 = (n: number | string): string => String(n).replace(/\D/g, '').padStart(15, '0');

// ---- EAN13 ---------------------------------------------------------------------------------------------------------
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** Modules (0/1) d'un EAN13 ; null si le code n'a pas 13 chiffres ou si la clé est fausse. */
export function modulesEan13(ean: string | null | undefined): string | null {
  if (!ean || !/^\d{13}$/.test(ean)) return null;
  const c = ean.split('').map(Number);
  const cle = (10 - (c.slice(0, 12).reduce((s, v, i) => s + v * (i % 2 === 0 ? 1 : 3), 0) % 10)) % 10;
  if (cle !== c[12]) return null;
  const parite = PARITE[c[0]];
  let m = '101';
  for (let i = 0; i < 6; i++) m += (parite[i] === 'L' ? L : G)[c[i + 1]];
  m += '01010';
  for (let i = 0; i < 6; i++) m += R[c[i + 7]];
  return m + '101';
}

function dessinerEan13(doc: PDFKit.PDFDocument, ean: string, x: number, y: number, largeur: number, hauteur: number): void {
  const modules = modulesEan13(ean);
  if (!modules) return;
  const w = largeur / modules.length;
  const hautBarres = hauteur - 2.5 * MM;
  doc.fillColor('#000');
  for (let i = 0; i < modules.length; i++) {
    if (modules[i] !== '1') continue;
    // Barres de garde (début, milieu, fin) un peu plus longues que les autres.
    const garde = i < 3 || (i >= 45 && i < 50) || i >= 92;
    doc.rect(x + i * w, y, w, garde ? hautBarres + 1.2 * MM : hautBarres).fill();
  }
  doc.font('Helvetica').fontSize(2.5 * MM * 0.9).fillColor('#000');
  doc.text(ean.split('').join(' '), x, y + hautBarres + 1.3 * MM, { width: largeur, align: 'center', lineBreak: false });
}

// ---- Mise en page --------------------------------------------------------------------------------------------------
const LOGO = readFileSync(join(__dirname, 'assets', 'logo-abc.png'));

function entete(doc: PDFKit.PDFDocument, d: DonneesBonCommande): void {
  const x0 = MARGE.g;
  const y0 = MARGE.h;
  const largeurGauche = (A4.l - MARGE.g - MARGE.d) * 0.6;
  doc.image(LOGO, x0 + 5, y0 + 5, { width: 90 * PX, height: 90 * PX });
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(10 * PX + 1.5);
  doc.text('Abcosmetique', x0 + 120 * PX, y0 + 8, { lineBreak: false });
  doc.font('Helvetica').fontSize(10 * PX + 0.5);
  [
    'SA BONNEUIL EXPLOI LEC 94 BONNEUIL',
    '1/3, RUE DU BI-CENTENAIRE',
    'CENTRE CIAL ACHALAND',
    'MAG 42',
    '94380 BONNEUIL SUR MARNE',
    'FRANCE',
  ].forEach((l, i) => doc.text(l, x0 + 120 * PX, y0 + 26 + i * 9.4, { lineBreak: false }));

  const infos: [string, string, boolean][] = [
    ['Téléphone :', '+33 143777309', false],
    ['Fax :', '+33 143777308', false],
    ['SIRET :', '43974961500027', false],
    ['N°TVA :', 'FR66439749615', false],
    ['Client :', `#${d.client.code}`, true],
  ];
  infos.forEach(([k, v, gras], i) => {
    const y = y0 + 100 + i * 9.4;
    doc.font('Helvetica').fontSize(7.8).text(k, x0, y, { lineBreak: false });
    doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').text(v, x0 + 80 * PX, y, { lineBreak: false });
  });

  const xd = x0 + largeurGauche + 10;
  doc.font('Helvetica').fontSize(10).text(`Bonneuil, le ${formatJour(d.date)}`, xd, y0 + 2, { lineBreak: false });
  doc.fontSize(7.8).text("A l'attention de :", xd, y0 + 28, { lineBreak: false });
  let y = y0 + 44;
  doc.font('Helvetica-Bold').text(d.client.enseigne, xd, y, { lineBreak: false });
  y += 9.4;
  doc.font('Helvetica');
  for (const l of [d.client.adresse1, d.client.adresse2, d.client.adresse3, `${d.client.codePostal ?? ''} ${d.client.ville ?? ''}`.trim()]) {
    if (!l) continue;
    doc.text(l, xd, y, { lineBreak: false });
    y += 9.4;
  }
  y += 9.4;
  const bloc: [string, string, boolean][] = [];
  if (d.referenceClient) bloc.push(['N° Commande client :', d.referenceClient, false]);
  bloc.push(['N° Commande ABC :', d.numero, false]);
  bloc.push(['Date de livraison :', formatJour(d.dateLivraison), true]);
  bloc.push(['Promoteur :', d.promoteur, false]);
  for (const [k, v, gras] of bloc) {
    doc.font('Helvetica').text(k, xd, y, { lineBreak: false });
    doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').text(v, xd + 95, y, { lineBreak: false });
    y += 9.4;
  }
  doc.font('Helvetica-Bold').fontSize(14 * PX + 1.5).text(`Bon de commande au ${formatJour(d.date)}`, MARGE.g, y0 + HAUT_ENTETE - 22, {
    width: A4.l - MARGE.g - MARGE.d,
    align: 'center',
    lineBreak: false,
  });
}

function pied(doc: PDFKit.PDFDocument, page: number, total: number): void {
  const yb = A4.h - MARGE.b - HAUT_PIED;
  doc.font('Helvetica').fontSize(9 * PX + 0.3).fillColor('#888888');
  doc.text(
    'Accessoires Beauté Cosmétique Distribution - Siège social : 3, avenue des Violettes, Zac des petits Carreaux - 94386 Bonneuil-sur-Marne Cedex',
    MARGE.g,
    yb + 6,
    { width: A4.l - MARGE.g - MARGE.d, align: 'center', lineBreak: false },
  );
  doc.text(
    'RCS Créteil B 439 749 615 - SAS au capital de 701 000 euros - www.abcosmetique.com',
    MARGE.g,
    yb + 6 + 8,
    { width: A4.l - MARGE.g - MARGE.d, align: 'center', lineBreak: false },
  );
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(9);
  doc.text(`Page ${page}/${total}`, MARGE.g, yb + 6 + 20, { width: A4.l - MARGE.g - MARGE.d - 5, align: 'right', lineBreak: false });
}

// Le tableau occupe toute la largeur utile (mêmes proportions que le bon de l'ancien CRM).
const LARGEUR_TABLEAU = A4.l - MARGE.g - MARGE.d - 8;
const COL = [0.137, 0.294, 0.083, 0.108, 0.161, 0.217].map((part) => part * LARGEUR_TABLEAU);

export function genererBonCommandePdf(d: DonneesBonCommande): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 0, left: 0, right: 0, bottom: 0 },
      bufferPages: true,
      info: { Title: `Bon de commande ${d.numero}`, Author: 'ABC Cosmétique' },
    });
    const morceaux: Buffer[] = [];
    doc.on('data', (b: Buffer) => morceaux.push(b));
    doc.on('end', () => resolve(Buffer.concat(morceaux)));
    doc.on('error', reject);

    const xTab = MARGE.g + 4;
    const yMax = A4.h - MARGE.b - HAUT_PIED - 4;
    const haut = 28 * PX + 8;
    const hauteurLigne = 30 * PX + 8 + 4 * MM; // la place du code-barres (30 × 6 mm)
    const largeurTab = COL.reduce((s, v) => s + v, 0);

    const titres = (y: number): number => {
      doc.lineWidth(1).strokeColor('#000').rect(xTab, y, largeurTab, haut).stroke();
      let x = xTab;
      ['Code article', 'Désignation', 'PCB', 'Qté Cdéé', 'EAN13', 'Code barre'].forEach((t, i) => {
        doc.rect(x, y, COL[i], haut).stroke();
        doc.font('Helvetica-Bold').fontSize(12 * PX + 1).fillColor('#000');
        doc.text(t, x + 4, y + haut / 2 - 5, { width: COL[i] - 8, align: i < 2 ? 'left' : 'center', lineBreak: false });
        x += COL[i];
      });
      return y + haut;
    };

    let y = MARGE.h + HAUT_ENTETE;
    entete(doc, d);
    y = titres(y);
    for (const l of d.lignes) {
      if (y + hauteurLigne > yMax) {
        doc.addPage();
        entete(doc, d);
        y = titres(MARGE.h + HAUT_ENTETE);
      }
      let x = xTab;
      const cellules = [l.code, l.designation, l.pcb === null ? '' : String(l.pcb), String(l.quantite), l.ean ?? '', ''];
      cellules.forEach((t, i) => {
        doc.lineWidth(0.7).strokeColor('#000').rect(x, y, COL[i], hauteurLigne).stroke();
        if (i < 5) {
          let taille = i === 1 ? 10 * PX + 0.3 : 12 * PX + 1;
          doc.font('Helvetica').fontSize(taille).fillColor('#000');
          if (i !== 1) {
            // Code, PCB, quantité, EAN : sur une seule ligne, la taille baisse plutôt que de couper le texte.
            while (taille > 5 && doc.widthOfString(t) > COL[i] - 8) doc.fontSize((taille -= 0.5));
          }
          const dessus = i === 1 ? hauteurLigne / 2 - 8 : hauteurLigne / 2 - taille / 2;
          doc.text(t, x + 4, y + dessus, {
            width: COL[i] - 8,
            height: hauteurLigne - 6,
            align: i < 2 ? 'left' : 'center',
            ellipsis: i === 1,
            lineBreak: i === 1,
          });
        }
        x += COL[i];
      });
      if (l.ean) dessinerEan13(doc, l.ean, xTab + COL.slice(0, 5).reduce((s, v) => s + v, 0) + (COL[5] - 36 * MM) / 2, y + 6, 36 * MM, 11 * MM);
      y += hauteurLigne;
    }

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(pages.start + i);
      pied(doc, i + 1, pages.count);
    }
    doc.end();
  });
}
