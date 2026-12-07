import { readFile } from 'node:fs/promises';
import path from 'node:path';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

function Referencia({ href, children }) {
  // Los anexos son archivos del proyecto. La aplicación no los publica como páginas.
  if (href?.startsWith('data/')) {
    return <span>{children} (<code>{decodeURI(href)}</code>)</span>;
  }
  return <a href={href}>{children}</a>;
}

export default async function Instrucciones() {
  const contenido = await readFile(path.join(process.cwd(), 'MANUAL_VALIDACION.md'), 'utf8');
  return <article className="manual-validacion" aria-label="Instrucciones de validación">
    <Markdown remarkPlugins={[remarkGfm]} components={{ a: Referencia }}>{contenido}</Markdown>
  </article>;
}
