"use client";

/* Botón para reclamar el saldo ahí mismo con la extensión Freighter (hoy Varial), en testnet.
   - El flujo (freighter-api + stellar-sdk/base) se baja con import() al pulsar, o al acercar el puntero o el foco: la
     página no carga ese código si nadie lo usa.
   - Un solo botón principal que cambia de texto: el foco del teclado no se pierde entre estados. Cuando ya no hay nada
     que pulsar, el foco pasa al título del aviso.
   - Sin mascota: aquí hay dinero y errores (docs/GUIA-UI.md). */

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CircleCheck, Info, Loader2, RotateCcw, TriangleAlert, Wallet } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { Detalle } from "@/components/compacto/Detalle";
import { useLang } from "@/components/i18n/Idioma";
import { accionPara, estadoConfirmado, SITIO_FREIGHTER, type Motivo, type SaldoPorReclamar } from "@/lib/reclamar/logica";
import type { Paso, Resultado } from "@/lib/reclamar/flujo";
import { useConfirmarSaldo } from "./SaldoEnVivo";
import { TEXTOS } from "./textos";

const cargarFlujo = () => import("@/lib/reclamar/flujo");

type Fase = { tipo: "quieto" } | { tipo: "paso"; paso: Paso; hash?: string } | { tipo: "fin"; r: Resultado };

/** Cuándo avisar que algo va lento. */
const LENTO_MS: Record<Paso, number> = { conectando: 10_000, firmando: 12_000, revisando: 6_000, fondeando: 10_000, enviando: 10_000, confirmando: 12_000 };
/** Avisos que son un paso normal y no una falla. */
const TRANQUILOS: ReadonlySet<Motivo> = new Set(["falta_trustline", "sin_fondear", "cancelado", "ya_reclamado", "recuperado", "vencido"]);

const corta = (g: string) => `${g.slice(0, 6)}…${g.slice(-6)}`;
const urlTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

export function ReclamarConFreighter({
  saldo,
  cerrado,
  aMano,
}: {
  saldo: SaldoPorReclamar;
  /** Lo que se dice cuando la página ya sabe que no se puede reclamar (reclamado, vencido…). */
  cerrado?: string;
  /** Pasos para hacerlo sin este botón. */
  aMano: React.ReactNode;
}) {
  const lang = useLang();
  const x = TEXTOS[lang];
  const confirmarSaldo = useConfirmarSaldo();
  const [fase, setFase] = useState<Fase>({ tipo: "quieto" });
  const [lento, setLento] = useState<Paso | null>(null);
  /** Cada intento lleva número: dejar de esperar o salir de la página invalida al que esté corriendo. */
  const intento = useRef(0);
  const corriendo = useRef(false);
  const boton = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLParagraphElement>(null);

  useEffect(
    () => () => {
      intento.current++;
      corriendo.current = false;
    },
    [],
  );

  const paso = fase.tipo === "paso" ? fase.paso : null;
  useEffect(() => {
    if (!paso) return;
    const t = setTimeout(() => setLento(paso), LENTO_MS[paso]);
    return () => clearTimeout(t);
  }, [paso]);

  const fin = fase.tipo === "fin" ? fase.r : null;
  const accion = fin ? (fin.ok ? null : accionPara(fin.motivo)) : "reclamar";
  const terminado = fin !== null && accion === null;

  // Ya no hay botón: el foco pasa al resultado.
  useEffect(() => {
    if (terminado) titulo.current?.focus();
  }, [terminado]);

  const correr = useCallback(
    async (que: "reclamar" | "trustline" | "fondear" | "revisar") => {
      if (corriendo.current) return;
      corriendo.current = true;
      const mio = ++intento.current;
      const vigente = () => intento.current === mio;
      const avisar = (p: Paso, hash?: string) => {
        if (vigente()) setFase({ tipo: "paso", paso: p, hash });
      };
      const pendiente = fin && !fin.ok ? fin.pendiente : undefined;
      setLento(null);
      avisar(que === "revisar" ? "confirmando" : que === "fondear" ? "fondeando" : "conectando", pendiente?.hash);
      let r: Resultado;
      try {
        const flujo = await cargarFlujo();
        if (que === "revisar" && pendiente) r = await flujo.confirmar(pendiente, { avisar, vigente });
        else {
          const falla = que === "fondear" ? await flujo.fondear(saldo, { avisar, vigente }) : null;
          r = falla ?? (await flujo.reclamar(saldo, { avisar, vigente, aceptaTrustline: que === "trustline" }));
        }
      } catch {
        // Con el intento vigente solo llega aquí lo que falla antes de enviar (p. ej. no se pudo bajar el código).
        r = { ok: false, motivo: "sin_codigo" };
      }
      if (!vigente()) return;
      corriendo.current = false;
      setFase({ tipo: "fin", r });
      // La tarjeta del saldo se pone al día con esto y no con otra lectura del servidor (ver SaldoEnVivo.tsx).
      const estado = estadoConfirmado(r);
      if (estado) confirmarSaldo(estado);
    },
    [fin, saldo, confirmarSaldo],
  );

  const dejar = () => {
    intento.current++;
    corriendo.current = false;
    setFase({ tipo: "quieto" });
    // «Dejar de esperar» desaparece: el foco vuelve al botón principal.
    boton.current?.focus();
  };

  const ocupado = paso !== null;
  const pulsar = () => {
    if (ocupado || !accion) return;
    if (accion === "recargar") window.location.reload();
    else void correr(accion);
  };

  const texto = paso
    ? x.boton
    : !fin || !accion
      ? x.boton
      : accion === "reclamar"
        ? x.otraVez
        : x.acciones[accion];

  // La página ya dice que está reclamado o vencido y aquí no hubo ningún intento.
  if (cerrado && fase.tipo === "quieto") return <p className="mt-4 text-[15px] text-muted">{cerrado}</p>;

  const sePuedeDejar = paso === "conectando" || paso === "firmando";
  const falla = fin && !fin.ok ? fin : null;

  return (
    <div className="mt-4 min-w-0">
      {fin?.ok && (
        <div className="rounded-xl border border-leaf/40 bg-leaf-soft p-4">
          <p ref={titulo} tabIndex={-1} className="flex items-center gap-2 font-semibold text-ink outline-none">
            <CircleCheck className="size-5 shrink-0 text-leaf-fg" aria-hidden /> {x.listo}
          </p>
          <p className="mt-1 text-sm text-muted">{x.listoTexto(fin.trustline)}</p>
          <Hash hash={fin.hash} etiqueta={x.verTx} pestana={lang === "es" ? "(se abre en otra pestaña)" : "(opens in a new tab)"} />
        </div>
      )}

      {falla && (
        <Aviso motivo={falla.motivo} conBoton={accion !== null}>
          <p ref={titulo} tabIndex={-1} className="font-semibold text-ink outline-none">
            {x.avisos[falla.motivo](datos(saldo, falla.cuentaActiva)).titulo}
          </p>
          <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{x.avisos[falla.motivo](datos(saldo, falla.cuentaActiva)).texto}</p>
          {falla.motivo === "sin_freighter" && (
            <a
              href={SITIO_FREIGHTER}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-banana-fg underline-offset-4 hover:underline"
            >
              {x.sitio}
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">{lang === "es" ? "(se abre en otra pestaña)" : "(opens in a new tab)"}</span>
            </a>
          )}
          {falla.codigo && (
            <p className="mt-2 text-xs text-subtle [overflow-wrap:anywhere]">
              {x.detalle}: <span className="font-mono">{falla.codigo}</span>
            </p>
          )}
          {falla.hash && (
            <Hash
              hash={falla.hash}
              etiqueta={falla.motivo === "ya_reclamado" || falla.motivo === "recuperado" ? x.txCobro : x.txEnviada}
              pestana={lang === "es" ? "(se abre en otra pestaña)" : "(opens in a new tab)"}
            />
          )}
        </Aviso>
      )}

      {/* Región viva fija: solo cambia su texto, así el lector de pantalla anuncia cada paso. */}
      <div role="status" aria-live="polite" className={ocupado ? "mb-3 rounded-xl border border-line bg-surface-2/60 p-3.5 text-sm text-ink" : "sr-only"}>
        {paso && <p>{x.pasos[paso]}</p>}
        {paso && lento === paso && <p className="mt-1.5 text-muted">{x.lento[paso]}</p>}
      </div>
      {fase.tipo === "paso" && fase.hash && (
        <Hash hash={fase.hash} etiqueta={x.txEnviada} pestana={lang === "es" ? "(se abre en otra pestaña)" : "(opens in a new tab)"} />
      )}

      {!terminado && (
        <>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Button
              ref={boton}
              onClick={pulsar}
              onPointerEnter={() => void cargarFlujo().catch(() => {})}
              onFocus={() => void cargarFlujo().catch(() => {})}
              aria-disabled={ocupado || undefined}
              aria-busy={ocupado || undefined}
              whileHover={ocupado ? {} : { scale: 1.03 }}
              whileTap={ocupado ? {} : { scale: 0.97 }}
              className="max-w-full aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
            >
              {ocupado ? (
                <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : fin && accion !== "trustline" && accion !== "fondear" ? (
                <RotateCcw className="size-4 shrink-0" aria-hidden />
              ) : (
                <Wallet className="size-4 shrink-0" aria-hidden />
              )}
              {texto}
            </Button>
            {sePuedeDejar && (
              <Button variant="secondary" onClick={dejar}>
                {x.dejar}
              </Button>
            )}
          </div>
          {fase.tipo === "quieto" && <p className="mt-2.5 text-sm text-subtle">{x.nota}</p>}
          <Detalle resumen={x.aMano} abierto={falla?.motivo === "sin_freighter"} className="mt-3">
            {aMano}
          </Detalle>
        </>
      )}
    </div>
  );
}

const datos = (s: SaldoPorReclamar, activa?: string) => ({ destino: corta(s.destination), asset: s.asset, activa: activa ? corta(activa) : undefined });

/** Con botón, el aviso se anuncia solo (role=alert). Sin botón recibe el foco, y anunciarlo además lo leería dos veces. */
function Aviso({ motivo, conBoton, children }: { motivo: Motivo; conBoton: boolean; children: React.ReactNode }) {
  const tranquilo = TRANQUILOS.has(motivo);
  const Icono = tranquilo ? Info : TriangleAlert;
  return (
    <div
      role={conBoton ? "alert" : undefined}
      className={`flex items-start gap-3 rounded-xl border p-4 ${tranquilo ? "border-line-strong bg-surface-2/60" : "border-danger/40 bg-danger-soft"}`}
    >
      <Icono className={`mt-0.5 size-5 shrink-0 ${tranquilo ? "text-muted" : "text-danger"}`} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Hash({ hash, etiqueta, pestana }: { hash: string; etiqueta: string; pestana: string }) {
  return (
    <p className="mt-2 text-sm">
      <a
        href={urlTx(hash)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1 font-semibold text-banana-fg underline-offset-4 hover:underline"
      >
        {etiqueta}
        <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
        <span className="sr-only">{pestana}</span>
      </a>
      <span className="block break-all font-mono text-[13px] text-ink select-all">{hash}</span>
    </p>
  );
}
