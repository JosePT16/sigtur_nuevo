import './globals.css';

export const metadata = {
  title: 'SIGTUR · Inventario turístico',
  description: 'Consulta y edición de destinos, productos, atractivos y centros de soporte.',
};

export default function Layout({ children }) {
  return <html lang="es"><body>{children}</body></html>;
}
