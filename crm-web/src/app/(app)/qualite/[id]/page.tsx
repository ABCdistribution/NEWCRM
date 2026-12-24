import { notFound } from 'next/navigation';
import { RappelDetail } from '@/components/rappel-detail';
import { getBordereau } from '@/lib/api';
import { requireRole, TOUS_ROLES } from '@/lib/roles';

export const metadata = { title: 'Bordereau de rappel' };

export default async function BordereauPage({ params }: { params: Promise<{ id: string }> }) {
  const acces = await requireRole(TOUS_ROLES);
  if (acces.refuse) return acces.refuse;

  const bordereau = await getBordereau((await params).id);
  if (!bordereau) notFound();

  return <RappelDetail bordereau={bordereau} />;
}
