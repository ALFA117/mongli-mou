import { Clock, KeyRound, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas, type Pestana } from "@/components/compacto/Pestanas";
import { CodeBlock } from "./CodeBlock";
import { TryItDiferido } from "./TryItDiferido";
import { idioma } from "@/lib/idioma-servidor";
import type { Lang } from "@/lib/i18n";
import { ENDPOINTS, curlExample, localizeEndpoint, tsExample, type Endpoint, type Method, type Param, type Status } from "./spec";

/* Componente de SERVIDOR: el idioma llega por prop o se lee de la ruta con idioma(). Recibe el endpoint en cualquier
   idioma y lo muestra en el de la página. Qué notas van a la vista y si un texto se parte en viñetas se decide con el
   texto en español, para que la página se vea igual en los dos idiomas. */
const UI = {
  es: {
    live: "En vivo",
    where: { body: "cuerpo", query: "query", path: "ruta", header: "encabezado" },
    params: "Parámetros",
    param: "Parámetro",
    description: "Descripción",
    required: "obligatorio",
    optional: "opcional",
    response: "Respuesta",
    exampleResponse: "Respuesta de ejemplo",
    cache: "caché",
    requiresKey: "Requiere sk_test",
    optionalKey: "Llave opcional",
    keyForUsdc: "sk_test para USDC",
    beta: "Planeado para la beta en testnet. Esta ruta todavía no responde y su forma puede cambiar antes de publicarse.",
    note: "Nota:",
    noParams: "No lleva parámetros.",
    oneMoreNote: "Una nota más",
    moreNotes: (n: number) => `${n} notas más`,
    tryLive: "Probar en vivo",
    examplesOf: (t: string) => `Ejemplos de ${t}`,
  },
  en: {
    live: "Live",
    where: { body: "body", query: "query", path: "path", header: "header" },
    params: "Parameters",
    param: "Parameter",
    description: "Description",
    required: "required",
    optional: "optional",
    response: "Response",
    exampleResponse: "Example response",
    cache: "cache",
    requiresKey: "Requires sk_test",
    optionalKey: "Optional key",
    keyForUsdc: "sk_test for USDC",
    beta: "Planned for the testnet beta. This route doesn't respond yet and its shape may change before it's published.",
    note: "Note:",
    noParams: "No parameters.",
    oneMoreNote: "One more note",
    moreNotes: (n: number) => `${n} more notes`,
    tryLive: "Try it live",
    examplesOf: (t: string) => `${t} examples`,
  },
} as const;

const METHOD_STYLE: Record<Method, string> = {
  GET: "bg-leaf-soft text-leaf-fg",
  POST: "bg-banana-soft text-banana-fg",
  PUT: "bg-info-soft text-info",
  DELETE: "bg-danger-soft text-danger",
};

export function MethodPill({ method }: { method: Method }) {
  return (
    <span className={`inline-flex min-w-12 justify-center rounded-md px-2 py-0.5 font-mono text-xs font-bold ${METHOD_STYLE[method]}`}>
      {method}
    </span>
  );
}

export async function StatusBadge({ status, lang }: { status: Status; lang?: Lang }) {
  const l = lang ?? (await idioma());
  return status === "live" ? (
    <Badge tone="accent">
      <span className="relative flex size-2" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-leaf opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2 rounded-full bg-leaf" />
      </span>
      {UI[l].live}
    </Badge>
  ) : (
    <Badge tone="info">Beta</Badge>
  );
}

function ParamsTable({ params, lang }: { params: Param[]; lang: Lang }) {
  const ui = UI[lang];
  const where = ui.where;
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{ui.params}</caption>
        <thead className="bg-surface-2 text-xs text-subtle">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              {ui.param}
            </th>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">
              {ui.description}
            </th>
          </tr>
        </thead>
        <tbody>
          {params.map((p) => (
            <tr key={`${p.in}-${p.name}`} className="border-t border-line align-top">
              <td className="px-4 py-3">
                <code className="font-mono text-[13px] font-semibold text-ink">{p.name}</code>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                  <span className="text-info">{p.type}</span>
                  <span className="text-subtle">· {where[p.in]}</span>
                  {p.required ? (
                    <span className="text-danger">{ui.required}</span>
                  ) : (
                    <span className="text-subtle">{ui.optional}</span>
                  )}
                </div>
                <p className="mt-2 text-muted sm:hidden">{p.description}</p>
              </td>
              <td className="hidden px-4 py-3 text-muted sm:table-cell">{p.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* Notas que siempre van a la vista: topes y límites, avisos de simulado/testnet/demostración, eventos que no son
   reales, saldos que nadie recupera solo, llaves que hacen falta o que no sirven en producción. El resto se pliega. */
const NOTA_A_LA_VISTA =
  /tope|l[ií]mite|simulad|simulated:\s*true|no [oó]rdenes reales|testnet|sin valor|demostraci|no transfieras|nadie recupera|no sirven en producci|gratis con POST|pending_orders_limit/i;

/* Un texto largo se lee mejor como una frase corta y viñetas: la primera oración va como párrafo y el resto, una por
   viñeta. Los textos cortos quedan en un solo párrafo. No se pierde ni se esconde nada: todo queda a la vista. */
const PALABRAS_MAX = 45;

/** ¿El texto es lo bastante largo para partirlo en viñetas? (Con el texto en español se decide para los dos idiomas.) */
export const esTextoLargo = (texto: string) => texto.trim().split(/\s+/).length > PALABRAS_MAX;

export function TextoPartido({ texto, className, partir }: { texto: string; className?: string; partir?: boolean }) {
  const frases = (partir ?? esTextoLargo(texto)) ? texto.trim().split(/(?<=[.!?])\s+(?=\S)/) : [texto];
  if (frases.length < 2) return <p className={className}>{texto}</p>;
  const [primera, ...resto] = frases;
  return (
    <div className={className}>
      <p>{primera}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 marker:text-subtle">
        {resto.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </div>
  );
}

function etiquetasRespuesta(ep: Endpoint, respuesta: string) {
  const todas = [ep.responseStatus, ...(ep.extraResponses ?? []).map((r) => r.status)];
  const vistas = new Map<number, number>();
  return todas.map((st, i) => {
    const n = (vistas.get(st) ?? 0) + 1;
    vistas.set(st, n);
    const base = i === 0 ? `${respuesta} ${st}` : String(st);
    return n > 1 ? `${base} · ${n}` : base;
  });
}

export async function EndpointSection({ ep: recibido, lang }: { ep: Endpoint; lang?: Lang }) {
  const l = lang ?? (await idioma());
  const ui = UI[l];
  const base = ENDPOINTS.find((e) => e.id === recibido.id) ?? recibido; // en español: decide qué va a la vista
  const ep = localizeEndpoint(recibido, l);
  const response = JSON.stringify(ep.response, null, 2);
  const etiquetas = etiquetasRespuesta(ep, ui.response);
  const aLaVista = (base.notes ?? []).map((n) => NOTA_A_LA_VISTA.test(n));
  const notasVisibles = ep.notes?.filter((_, i) => aLaVista[i]) ?? [];
  const notasPlegadas = ep.notes?.filter((_, i) => !aLaVista[i]) ?? [];

  const ejemplos: Pestana[] = [
    { id: "curl", label: "cURL", contenido: <CodeBlock code={curlExample(ep)} lang="bash" title="cURL" /> },
    { id: "ts", label: "TypeScript", contenido: <CodeBlock code={tsExample(ep)} lang="ts" title="TypeScript" /> },
    {
      id: "respuesta",
      label: etiquetas[0],
      contenido: (
        <CodeBlock
          code={response}
          lang="json"
          title={
            <span>
              {ui.exampleResponse} · <span className="text-[#5fd39b]">{ep.responseStatus}</span>
            </span>
          }
        />
      ),
    },
    ...(ep.extraResponses ?? []).map((r, i) => ({
      id: `extra-${i}`,
      label: etiquetas[i + 1],
      contenido: (
        <CodeBlock
          code={JSON.stringify(r.body, null, 2)}
          lang="json"
          title={
            <span>
              {r.title} · <span className="text-[#5fd39b]">{r.status}</span>
            </span>
          }
        />
      ),
    })),
  ];

  return (
    <section
      id={ep.id}
      aria-labelledby={`${ep.id}-title`}
      className="scroll-mt-36 border-t border-line py-8"
    >
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-8">
        <div className="min-w-0">
          <h3 id={`${ep.id}-title`} className="text-xl font-semibold leading-snug text-ink">
            {ep.title}
          </h3>
          <p className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
            <MethodPill method={ep.method} />
            <code className="break-all font-mono text-sm text-ink">/api/v1{ep.path}</code>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <StatusBadge status={ep.status} lang={l} />
            {ep.cache && (
              <Badge tone="neutral">
                <Clock className="size-3" aria-hidden /> {ui.cache} {ep.cache}
              </Badge>
            )}
            {ep.auth === "secret" && (
              <Badge tone="neutral">
                <LockKeyhole className="size-3" aria-hidden /> {ui.requiresKey}
              </Badge>
            )}
            {ep.auth === "optional" && (
              <Badge tone="neutral">
                <LockKeyhole className="size-3" aria-hidden /> {ep.exampleNeedsKey ? ui.keyForUsdc : ui.optionalKey}
              </Badge>
            )}
            {ep.idempotent && (
              <Badge tone="neutral">
                <KeyRound className="size-3" aria-hidden /> Idempotency-Key
              </Badge>
            )}
          </div>
          <TextoPartido texto={ep.summary} partir={esTextoLargo(base.summary)} className="mt-3 text-[15px] leading-relaxed text-muted" />

          {ep.status === "beta" && (
            <p className="mt-3 rounded-xl border border-info/25 bg-info-soft px-4 py-2.5 text-sm text-ink">
              {ui.beta}
            </p>
          )}

          {notasVisibles.length > 0 && (
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {notasVisibles.map((n) => (
                <li key={n}>
                  <span className="font-semibold text-ink">{ui.note}</span> {n}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 flex flex-col">
            {ep.params.length ? (
              <Detalle resumen={`${ui.params} (${ep.params.length})`}>
                <ParamsTable params={ep.params} lang={l} />
              </Detalle>
            ) : (
              <p className="flex min-h-10 items-center text-sm text-muted">{ui.noParams}</p>
            )}
            {notasPlegadas.length > 0 && (
              <Detalle resumen={notasPlegadas.length === 1 ? ui.oneMoreNote : ui.moreNotes(notasPlegadas.length)}>
                <ul className="space-y-2">
                  {notasPlegadas.map((n) => (
                    <li key={n}>
                      <span className="font-semibold text-ink">{ui.note}</span> {n}
                    </li>
                  ))}
                </ul>
              </Detalle>
            )}
            {ep.status === "live" && ep.tryFields && (
              <Detalle resumen={ui.tryLive}>
                <TryItDiferido method={ep.method} path={ep.path} fields={ep.tryFields} auth={ep.auth} />
              </Detalle>
            )}
          </div>
        </div>

        <div className="min-w-0 xl:sticky xl:top-24 xl:self-start">
          <Pestanas etiqueta={ui.examplesOf(ep.title)} tabs={ejemplos} />
        </div>
      </div>
    </section>
  );
}
