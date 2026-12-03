import { redirect } from 'next/navigation';
import { configuracionAcceso, sesionValida } from '../../lib/sesion';
import FormularioAcceso from './formulario';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ingresar a SIGTUR' };

export default async function Ingresar() {
  if (await sesionValida()) redirect('/');

  return <main className="pagina-acceso">
    <section className="panel-acceso" aria-labelledby="titulo-acceso">
      <p className="marca-acceso">SIGTUR</p>
      <h1 id="titulo-acceso">Ingresar</h1>
      <FormularioAcceso configurado={Boolean(configuracionAcceso())} />
    </section>
  </main>;
}
