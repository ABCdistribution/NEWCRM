import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { CreateNewsDto } from './dto/create-news.dto';
import { UpdateNewsDto } from './dto/update-news.dto';
import { filtreModifieDepuis, TRI_MODIFIE_DEPUIS } from '../common/modifie-depuis';

const EXTRAIT_MAX = 200;

/** Taille maximale du fichier attaché (alignée sur l'intercepteur du contrôleur). */
export const FICHIER_TAILLE_MAX = 10 * 1024 * 1024;
const NOM_FICHIER_MAX = 200;

/** Types acceptés pour le fichier d'une news. */
export const MIMES_FICHIER_NEWS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'] as const;

/** Type réel d'après les octets magiques ; undefined si non reconnu. */
export function mimeDepuisOctets(b: Buffer): (typeof MIMES_FICHIER_NEWS)[number] | undefined {
  const debut = (txt: string, decalage = 0) => b.length >= decalage + txt.length && b.toString('latin1', decalage, decalage + txt.length) === txt;
  if (debut('%PDF-')) return 'application/pdf';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (debut('RIFF') && debut('WEBP', 8)) return 'image/webp';
  if (debut('GIF8')) return 'image/gif';
  return undefined;
}

/** Nom de fichier sans chemin ni caractère de contrôle, 200 caractères au plus (extension conservée). */
export function assainirNomFichier(brut: string): string {
  // multer lit les noms en latin1 : on retrouve l'UTF-8 d'origine quand c'est possible.
  let nom = brut;
  const utf8 = Buffer.from(brut, 'latin1').toString('utf8');
  if (!utf8.includes('�')) nom = utf8;
  nom = nom
    .replace(/[\u0000-\u001f\u007f"]/g, '')
    .split(/[\\/]/)
    .pop()!
    .trim()
    .replace(/^\.+/, '');
  if (!nom) return 'fichier';
  if (nom.length > NOM_FICHIER_MAX) {
    const point = nom.lastIndexOf('.');
    const ext = point > 0 && nom.length - point <= 10 ? nom.slice(point) : '';
    nom = nom.slice(0, NOM_FICHIER_MAX - ext.length) + ext;
  }
  return nom;
}

const newsInclude = {
  auteur: { select: { id: true, displayName: true } },
  // Jamais `donnees` ici : les octets ne sortent que par GET /news/:id/fichier.
  fichier: { select: { nom: true, mime: true, taille: true } },
} as const;

type NewsAvecAuteur = Prisma.NewsGetPayload<{ include: typeof newsInclude }>;

/** Rôles autorisés à administrer les news et à voir les brouillons. */
export function peutAdministrerNews(role: string): boolean {
  return role === Role.ADMIN || role === Role.MARKETING;
}

/** Début du contenu, coupé proprement sur un mot et suffixé d'une ellipse. */
export function extraitDe(contenu: string): string {
  const texte = contenu.replace(/\s+/g, ' ').trim();
  if (texte.length <= EXTRAIT_MAX) return texte;
  const coupe = texte.slice(0, EXTRAIT_MAX);
  const dernierEspace = coupe.lastIndexOf(' ');
  return `${(dernierEspace > EXTRAIT_MAX / 2 ? coupe.slice(0, dernierEspace) : coupe).trimEnd()}…`;
}

function formater(n: NewsAvecAuteur) {
  return {
    id: n.id,
    titre: n.titre,
    extrait: extraitDe(n.contenu),
    contenu: n.contenu,
    imageUrl: n.imageUrl,
    fichier: n.fichier ? { nom: n.fichier.nom, mime: n.fichier.mime, taille: n.fichier.taille } : null,
    publiee: n.publiee,
    publieeAt: n.publieeAt,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    // Auteur d'origine pour les news reprises de l'ancien système, sinon le créateur.
    auteur: { id: n.auteur.id, displayName: n.auteurNom ?? n.auteur.displayName },
  };
}

/**
 * News du siège. Globales (aucun périmètre secteur/région) : la seule restriction de lecture
 * est la visibilité des brouillons, réservée aux administrateurs (MARKETING, ADMIN).
 */
@Injectable()
export class NewsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Filtre de visibilité selon le rôle : non supprimées, et publiées sauf pour les administrateurs. */
  private visibles(role: string): Prisma.NewsWhereInput {
    return peutAdministrerNews(role) ? { deletedAt: null } : { deletedAt: null, publiee: true };
  }

  /**
   * `depuis` (synchro incrémentale) : news modifiées depuis l'instant donné, supprimées logiquement comprises ; la
   * visibilité des brouillons reste celle du rôle (un non-administrateur ne reçoit jamais un brouillon, supprimé ou non).
   */
  async list(role: string, page = 1, pageSize = 20, depuis?: Date) {
    const { deletedAt: _deletedAt, ...visibilite } = this.visibles(role);
    const where: Prisma.NewsWhereInput = depuis
      ? { ...visibilite, ...filtreModifieDepuis(depuis) }
      : this.visibles(role);
    const [total, items] = await Promise.all([
      this.prisma.news.count({ where }),
      this.prisma.news.findMany({
        where,
        include: newsInclude,
        orderBy: depuis ? TRI_MODIFIE_DEPUIS : [{ publieeAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    // En synchro, deletedAt s'ajoute au format habituel pour que l'app efface les news supprimées.
    return { items: items.map((n) => (depuis ? { ...formater(n), deletedAt: n.deletedAt } : formater(n))), total, page, pageSize };
  }

  async get(id: string, role: string) {
    const n = await this.prisma.news.findFirst({
      where: { id, ...this.visibles(role) },
      include: newsInclude,
    });
    if (!n) throw new NotFoundException('News introuvable');
    return formater(n);
  }

  async create(dto: CreateNewsDto, auteurId: string) {
    const publiee = dto.publiee ?? false;
    const n = await this.prisma.news.create({
      data: {
        titre: dto.titre.trim(),
        contenu: dto.contenu.trim(),
        imageUrl: dto.imageUrl ?? null,
        publiee,
        publieeAt: publiee ? new Date() : null,
        auteurId,
      },
      include: newsInclude,
    });
    return formater(n);
  }

  async update(id: string, dto: UpdateNewsDto) {
    const actuelle = await this.prisma.news.findFirst({ where: { id, deletedAt: null } });
    if (!actuelle) throw new NotFoundException('News introuvable');

    const data: Prisma.NewsUpdateInput = {};
    if (dto.titre !== undefined) data.titre = dto.titre.trim();
    if (dto.contenu !== undefined) data.contenu = dto.contenu.trim();
    if (dto.imageUrl !== undefined) data.imageUrl = dto.imageUrl;
    if (dto.publiee !== undefined && dto.publiee !== actuelle.publiee) {
      data.publiee = dto.publiee;
      data.publieeAt = dto.publiee ? new Date() : null;
    }
    const n = await this.prisma.news.update({ where: { id }, data, include: newsInclude });
    return formater(n);
  }

  /**
   * Attache (ou remplace) l'unique fichier d'une news. Contrôle du type déclaré ET des octets magiques.
   * La news est marquée modifiée (updatedAt) pour que la synchro mobile la renvoie.
   */
  async setFichier(id: string, f: { originalname: string; mimetype: string; size: number; buffer: Buffer }) {
    const actuelle = await this.prisma.news.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!actuelle) throw new NotFoundException('News introuvable');

    const mime = (f.mimetype ?? '').toLowerCase();
    if (!(MIMES_FICHIER_NEWS as readonly string[]).includes(mime)) {
      throw new BadRequestException('Type de fichier non accepté : image (JPEG, PNG, WebP, GIF) ou PDF uniquement.');
    }
    if (!f.buffer || f.buffer.length === 0) throw new BadRequestException('Le fichier est vide.');
    if (f.buffer.length > FICHIER_TAILLE_MAX) throw new BadRequestException('Le fichier dépasse 10 Mo.');
    if (mimeDepuisOctets(f.buffer) !== mime) {
      throw new BadRequestException('Le contenu du fichier ne correspond pas à son type (image JPEG, PNG, WebP, GIF ou PDF attendu).');
    }

    const donnees = {
      nom: assainirNomFichier(f.originalname ?? ''),
      mime,
      taille: f.buffer.length,
      donnees: new Uint8Array(f.buffer),
    };
    await this.prisma.$transaction([
      this.prisma.newsFichier.upsert({
        where: { newsId: id },
        create: { newsId: id, ...donnees },
        update: { ...donnees, createdAt: new Date() },
      }),
      this.prisma.news.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    return { nom: donnees.nom, mime: donnees.mime, taille: donnees.taille };
  }

  /** Retire le fichier d'une news (sans erreur s'il n'y en avait pas). */
  async retirerFichier(id: string) {
    const actuelle = await this.prisma.news.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!actuelle) throw new NotFoundException('News introuvable');
    await this.prisma.$transaction([
      this.prisma.newsFichier.deleteMany({ where: { newsId: id } }),
      this.prisma.news.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    return { ok: true };
  }

  /** Octets du fichier ; mêmes règles de visibilité que la news (supprimée ou brouillon non administrable : 404). */
  async getFichier(id: string, role: string) {
    const f = await this.prisma.newsFichier.findFirst({
      where: { news: { id, ...this.visibles(role) } },
      select: { nom: true, mime: true, taille: true, donnees: true },
    });
    if (!f) throw new NotFoundException('Fichier introuvable');
    return f;
  }

  /** Suppression logique. */
  async remove(id: string) {
    const actuelle = await this.prisma.news.findFirst({ where: { id, deletedAt: null } });
    if (!actuelle) throw new NotFoundException('News introuvable');
    await this.prisma.news.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }
}
