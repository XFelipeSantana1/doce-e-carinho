import { MarcaWordmark } from "./MarcaWordmark";

// Lado da marca da tela de login. A coluna agora tem FOTO de confeitaria ao
// fundo (pedido do autor): a imagem cobre a coluna inteira e um degradê
// AREIA — a cor do papel do projeto — escurece a base onde o lockup fica
// pregado, para o texto escuro continuar com contraste sobre a foto.
//
// Regra que não muda: nada de faixa translúcida arredondada nem caixa; o
// wordmark continua "solto" sobre o papel, só que o papel agora é a foto.
//
// No celular o wordmark vira uma faixa no topo, à esquerda, sem foto — o
// rótulo de página não precisa de paisagem e a foto atrasaria o formulário.
const FOTO_CONFEITARIA = "/fotos/bancada-confeitaria.png";

export function MarcaLogin({ compacta = false }: { compacta?: boolean }): JSX.Element {
  return (
    <div
      aria-hidden={compacta ? undefined : "true"}
      className={
        compacta
          ? "bg-areia px-5 py-4 md:hidden"
          : "relative hidden items-end overflow-hidden bg-areia p-12 md:flex"
      }
    >
      {compacta ? null : (
        <>
          {/* Foto decorativa que preenche a coluna. */}
          <img
            src={FOTO_CONFEITARIA}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-top"
          />
          {/* Degradê concentrado na base para manter a marca legível. */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-areia via-areia/80 via-25% to-transparent to-[55%]"
          />
        </>
      )}
      <div className="relative flex flex-col gap-3">
        <MarcaWordmark grande={!compacta} />
        <p
          className={
            compacta
              ? "text-xs text-textoSuave"
              : "text-sm leading-relaxed text-textoSuave"
          }
        >
          Painel da confeitaria
        </p>
      </div>
    </div>
  );
}
