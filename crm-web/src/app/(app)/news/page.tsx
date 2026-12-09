import { Newspaper } from 'lucide-react';
import { BannierePage } from '@/components/banniere-page';
import { listNews, NEWS_ADMIN_ROLES } from '@/lib/news';
import { requireRole, TOUS_ROLES } from '@/lib/roles';
import { NewsBoard } from '@/components/news-board';

export const metadata = { title: 'Les News' };

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const acces = await requireRole(TOUS_ROLES);
  if (acces.refuse) return acces.refuse;
  const { me } = acces;

  const sp = await searchParams;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const data = await listNews(page);

  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <BannierePage titre="Les News" icone={Newspaper} />
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Impossible de charger les news. L&apos;API est-elle démarrée ?
        </p>
      </div>
    );
  }
  return <NewsBoard data={data} canManage={NEWS_ADMIN_ROLES.includes(me.role)} />;
}
