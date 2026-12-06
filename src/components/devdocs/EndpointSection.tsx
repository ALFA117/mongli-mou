import { Clock, KeyRound, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { CodeBlock, CodeTabs } from "./CodeBlock";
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

export function EndpointSection({ ep }: { ep: Endpoint }) {
  const examples = [
    { label: "cURL", lang: "bash" as const, code: curlExample(ep) },
    { label: "TypeScript", lang: "ts" as const, code: tsExample(ep) },
  ];
  const response = JSON.stringify(ep.response, null, 2);

  return (
    <section id={ep.id} aria-labelledby={`${ep.id}-title`} className="scroll-mt-36 border-t border-line py-12 [contain-intrinsic-size:auto_800px] [content-visibility:auto] lg:scroll-mt-24">
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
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
          <h3 id={`${ep.id}-title`} className="text-h3 text-ink">
            {ep.title}
          </h3>
          <p className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
            <MethodPill method={ep.method} />
            <code className="break-all font-mono text-sm text-ink">/api/v1{ep.path}</code>
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">{ep.summary}</p>

          {ep.status === "beta" && (
            <p className="mt-4 rounded-xl border border-info/25 bg-info-soft px-4 py-3 text-sm text-ink">
              Planeado para la beta en testnet. Esta ruta todavía no responde y su forma puede cambiar antes de publicarse.
            </p>
          )}

          <h4 className="mb-3 mt-8 text-sm font-semibold text-ink">Parámetros</h4>
          {ep.params.length ? (
            <ParamsTable params={ep.params} />
          ) : (
            <p className="text-sm text-muted">No lleva parámetros.</p>
          )}

          {ep.notes?.map((n) => (
            <p key={n} className="mt-3 text-sm text-muted">
              <span className="font-semibold text-ink">Nota:</span> {n}
            </p>
          ))}

          {ep.status === "live" && ep.tryFields && (
            <div className="mt-8">
              <TryIt method={ep.method} path={ep.path} fields={ep.tryFields} auth={ep.auth} />
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-4 xl:sticky xl:top-24 xl:self-start">
          <CodeTabs tabs={examples} />
          <CodeBlock
            code={response}
            lang="json"
            title={
              <span>
                Respuesta de ejemplo · <span className="text-[#5fd39b]">{ep.responseStatus}</span>
              </span>
            }
          />
          {ep.extraResponses?.map((r) => (
            <CodeBlock
              key={r.title}
              code={JSON.stringify(r.body, null, 2)}
              lang="json"
              title={
                <span>
                  {r.title} · <span className="text-[#5fd39b]">{r.status}</span>
                </span>
              }
            />
          ))}
        </div>
      </div>
    </section>
  );
}
