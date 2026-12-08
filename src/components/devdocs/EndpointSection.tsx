import { Clock, KeyRound, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas, type Pestana } from "@/components/compacto/Pestanas";
import { CodeBlock } from "./CodeBlock";
import { TryIt } from "./TryIt";
import { curlExample, tsExample, type Endpoint, type Method, type Param, type Status } from "./spec";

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

export function StatusBadge({ status }: { status: Status }) {
  return status === "live" ? (
    <Badge tone="accent">
      <span className="relative flex size-2" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-leaf opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2 rounded-full bg-leaf" />
      </span>
      En vivo
    </Badge>
  ) : (
    <Badge tone="info">Beta</Badge>
  );
}

function ParamsTable({ params }: { params: Param[] }) {
  const where = { body: "cuerpo", query: "query", path: "ruta", header: "encabezado" } as const;
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">Parámetros</caption>
        <thead className="bg-surface-2 text-xs text-subtle">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Parámetro
            </th>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">
              Descripción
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
                    <span className="text-danger">obligatorio</span>
                  ) : (
                    <span className="text-subtle">opcional</span>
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
   reales, saldos que nadie recupera solo y llaves que no sirven en producción. El resto se pliega. */
const NOTA_A_LA_VISTA =
  /tope|l[ií]mite|simulad|simulated:\s*true|no [oó]rdenes reales|testnet|sin valor|demostraci|no transfieras|nadie recupera|no sirven en producci/i;

/* Un texto largo se lee mejor como una frase corta y viñetas: la primera oración va como párrafo y el resto, una por
   viñeta. Los textos cortos quedan en un solo párrafo. No se pierde ni se esconde nada: todo queda a la vista. */
const PALABRAS_MAX = 45;

export function TextoPartido({ texto, className }: { texto: string; className?: string }) {
  const frases = texto.trim().split(/\s+/).length > PALABRAS_MAX ? texto.trim().split(/(?<=[.!?])\s+(?=\S)/) : [texto];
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

function etiquetasRespuesta(ep: Endpoint) {
  const todas = [ep.responseStatus, ...(ep.extraResponses ?? []).map((r) => r.status)];
  const vistas = new Map<number, number>();
  return todas.map((st, i) => {
    const n = (vistas.get(st) ?? 0) + 1;
    vistas.set(st, n);
    const base = i === 0 ? `Respuesta ${st}` : String(st);
    return n > 1 ? `${base} · ${n}` : base;
  });
}

export function EndpointSection({ ep }: { ep: Endpoint }) {
  const response = JSON.stringify(ep.response, null, 2);
  const etiquetas = etiquetasRespuesta(ep);
  const notasVisibles = ep.notes?.filter((n) => NOTA_A_LA_VISTA.test(n)) ?? [];
  const notasPlegadas = ep.notes?.filter((n) => !NOTA_A_LA_VISTA.test(n)) ?? [];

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
              Respuesta de ejemplo · <span className="text-[#5fd39b]">{ep.responseStatus}</span>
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
            <StatusBadge status={ep.status} />
            {ep.cache && (
              <Badge tone="neutral">
                <Clock className="size-3" aria-hidden /> caché {ep.cache}
              </Badge>
            )}
            {ep.auth === "secret" && (
              <Badge tone="neutral">
                <LockKeyhole className="size-3" aria-hidden /> Requiere sk_test
              </Badge>
            )}
            {ep.auth === "optional" && (
              <Badge tone="neutral">
                <LockKeyhole className="size-3" aria-hidden /> Llave opcional
              </Badge>
            )}
            {ep.idempotent && (
              <Badge tone="neutral">
                <KeyRound className="size-3" aria-hidden /> Idempotency-Key
              </Badge>
            )}
          </div>
          <TextoPartido texto={ep.summary} className="mt-3 text-[15px] leading-relaxed text-muted" />

          {ep.status === "beta" && (
            <p className="mt-3 rounded-xl border border-info/25 bg-info-soft px-4 py-2.5 text-sm text-ink">
              Planeado para la beta en testnet. Esta ruta todavía no responde y su forma puede cambiar antes de publicarse.
            </p>
          )}

          {notasVisibles.length > 0 && (
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {notasVisibles.map((n) => (
                <li key={n}>
                  <span className="font-semibold text-ink">Nota:</span> {n}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 flex flex-col">
            {ep.params.length ? (
              <Detalle resumen={`Parámetros (${ep.params.length})`}>
                <ParamsTable params={ep.params} />
              </Detalle>
            ) : (
              <p className="flex min-h-10 items-center text-sm text-muted">No lleva parámetros.</p>
            )}
            {notasPlegadas.length > 0 && (
              <Detalle resumen={notasPlegadas.length === 1 ? "Una nota más" : `${notasPlegadas.length} notas más`}>
                <ul className="space-y-2">
                  {notasPlegadas.map((n) => (
                    <li key={n}>
                      <span className="font-semibold text-ink">Nota:</span> {n}
                    </li>
                  ))}
                </ul>
              </Detalle>
            )}
            {ep.status === "live" && ep.tryFields && (
              <Detalle resumen="Probar en vivo">
                <TryIt method={ep.method} path={ep.path} fields={ep.tryFields} auth={ep.auth} />
              </Detalle>
            )}
          </div>
        </div>

        <div className="min-w-0 xl:sticky xl:top-24 xl:self-start">
          <Pestanas etiqueta={`Ejemplos de ${ep.title}`} tabs={ejemplos} />
        </div>
      </div>
    </section>
  );
}
