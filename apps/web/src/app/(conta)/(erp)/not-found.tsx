import Link from 'next/link';
import { linkClass } from '../../../components/ui';

export default function NotFound() {
  return (
    <>
      <h1 className="text-3xl font-bold">Não encontramos esta página</h1>
      <p>O endereço pode estar incompleto ou ser de outra conta.</p>
      <Link href="/painel" className={`${linkClass} self-start py-2`}>
        Voltar ao início
      </Link>
    </>
  );
}
