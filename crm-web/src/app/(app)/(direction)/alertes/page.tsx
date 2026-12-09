import { requireRole } from '@/lib/roles';
import { AlertesBoard } from '@/components/alertes-board';

export const metadata = { title: 'Centre d’alertes — Direction commerciale' };

export default async function AlertesPage() {
  const acces = await requireRole(['ADMIN']);
  if (acces.refuse) return acces.refuse;
  return <AlertesBoard canManageRules />;
}
