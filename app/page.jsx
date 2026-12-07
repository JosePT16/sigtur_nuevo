import { redirect } from 'next/navigation';
import { sesionValida } from '../lib/sesion';
import Inventario from './inventario';
import Manual from './manual';

export const dynamic = 'force-dynamic';

export default async function Page() {
  if (!await sesionValida()) redirect('/ingresar');
  return <Inventario manual={<Manual />} />;
}
