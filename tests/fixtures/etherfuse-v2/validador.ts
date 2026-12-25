/**
 * Validador pequeño de JSON Schema para comparar los fixtures con el OpenAPI de Etherfuse. Cubre solo las palabras
 * clave que usa ese documento y LANZA si encuentra otra: así una versión nueva no pasa por alto sin revisarse.
 * Es más estricto que el estándar en un punto: también marca los campos que el esquema no declara, que en un
 * fixture escrito a mano casi siempre son un nombre mal copiado.
 */

export type Esquema = Record<string, unknown>;

export interface OpenApi {
  info: { version: string; license?: { name?: string } };
  paths: Record<string, Record<string, OperacionOpenApi>>;
  webhooks: Record<string, { post: OperacionOpenApi }>;
  components: { schemas: Record<string, Esquema>; responses: Record<string, RespuestaOpenApi> };
}

export interface RespuestaOpenApi {
  $ref?: string;
  content?: Record<string, { schema: Esquema }>;
}

export interface OperacionOpenApi {
  operationId?: string;
  requestBody?: { content: Record<string, { schema: Esquema }> };
  responses: Record<string, RespuestaOpenApi>;
}

const ANOTACIONES = new Set(["description", "title", "example", "examples", "default", "deprecated"]);
const REGLAS = new Set([
  "$ref", "type", "enum", "oneOf", "allOf", "required", "properties", "additionalProperties", "propertyNames",
  "items", "format", "pattern", "minLength", "maxLength", "minimum", "maximum", "minProperties",
]);

const FORMATOS: Record<string, (v: string) => boolean> = {
  uuid: (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
  "date-time": (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v)),
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
  uri: (v) => URL.canParse(v),
};

const tipoDe = (v: unknown): string =>
  v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v;

const esObjeto = (v: unknown): v is Record<string, unknown> => tipoDe(v) === "object";

interface Resultado {
  errores: string[];
  /** Campos que algún esquema declaró en este nivel. */
  declarados: Set<string>;
  /** true si el esquema acepta campos libres (additionalProperties con esquema). */
  libre: boolean;
}

function revisar(doc: OpenApi, esquema: Esquema, valor: unknown, ruta: string): Resultado {
  const errores: string[] = [];
  const declarados = new Set<string>();
  let libre = false;
  const sumar = (r: Resultado) => {
    errores.push(...r.errores);
    r.declarados.forEach((d) => declarados.add(d));
    libre ||= r.libre;
  };

  for (const clave of Object.keys(esquema)) {
    if (!REGLAS.has(clave) && !ANOTACIONES.has(clave)) throw new Error(`Palabra clave sin soporte en ${ruta}: ${clave}`);
  }

  if (typeof esquema.$ref === "string") sumar(revisar(doc, resolver(doc, esquema.$ref), valor, ruta));

  if (esquema.type !== undefined) {
    const tipos = [esquema.type].flat() as string[];
    const real = tipoDe(valor);
    if (!tipos.includes(real) && !(real === "integer" && tipos.includes("number"))) {
      errores.push(`${ruta}: es ${real} y debe ser ${tipos.join(" o ")}`);
      return { errores, declarados, libre };
    }
  }
  if (Array.isArray(esquema.enum) && !esquema.enum.includes(valor)) {
    errores.push(`${ruta}: ${JSON.stringify(valor)} no está entre ${esquema.enum.join(", ")}`);
  }

  if (Array.isArray(esquema.allOf)) for (const parte of esquema.allOf as Esquema[]) sumar(revisar(doc, parte, valor, ruta));
  if (Array.isArray(esquema.oneOf)) {
    const intentos = (esquema.oneOf as Esquema[]).map((parte) => revisar(doc, parte, valor, ruta));
    const validos = intentos.filter((r) => r.errores.length === 0);
    if (validos.length === 1) sumar(validos[0]);
    else if (validos.length > 1) errores.push(`${ruta}: cumple ${validos.length} variantes de oneOf`);
    else errores.push(`${ruta}: no cumple ninguna variante (${intentos.map((r) => r.errores[0]).join(" | ")})`);
  }

  if (typeof valor === "string") {
    const { format, pattern, minLength, maxLength } = esquema as Record<string, never>;
    if (format && FORMATOS[format] && !FORMATOS[format](valor)) errores.push(`${ruta}: no es ${format}: ${valor}`);
    if (format && !FORMATOS[format]) throw new Error(`Formato sin soporte en ${ruta}: ${format}`);
    if (pattern && !new RegExp(pattern).test(valor)) errores.push(`${ruta}: no cumple ${pattern}`);
    if (minLength !== undefined && valor.length < minLength) errores.push(`${ruta}: mide menos de ${minLength}`);
    if (maxLength !== undefined && valor.length > maxLength) errores.push(`${ruta}: mide más de ${maxLength}`);
  }
  if (typeof valor === "number") {
    if (typeof esquema.minimum === "number" && valor < esquema.minimum) errores.push(`${ruta}: menor que ${esquema.minimum}`);
    if (typeof esquema.maximum === "number" && valor > esquema.maximum) errores.push(`${ruta}: mayor que ${esquema.maximum}`);
  }
  if (Array.isArray(valor) && esquema.items) {
    valor.forEach((v, i) => errores.push(...validar(doc, esquema.items as Esquema, v, `${ruta}[${i}]`)));
  }

  if (esObjeto(valor)) {
    const propiedades = (esquema.properties ?? {}) as Record<string, Esquema>;
    for (const falta of ((esquema.required ?? []) as string[]).filter((r) => !(r in valor))) {
      errores.push(`${ruta}: falta ${falta}`);
    }
    if (typeof esquema.minProperties === "number" && Object.keys(valor).length < esquema.minProperties) {
      errores.push(`${ruta}: tiene menos de ${esquema.minProperties} campos`);
    }
    for (const [nombre, contenido] of Object.entries(valor)) {
      if (nombre in propiedades) {
        declarados.add(nombre);
        errores.push(...validar(doc, propiedades[nombre], contenido, `${ruta}.${nombre}`));
      } else if (esObjeto(esquema.additionalProperties)) {
        libre = true;
        errores.push(...validar(doc, esquema.additionalProperties, contenido, `${ruta}.${nombre}`));
      }
      // `additionalProperties: false` no se revisa aquí: OccupationAnswers lo declara y se combina por allOf con el
      // campo `type`, así que al pie de la letra nada lo cumpliría. Los campos de más se marcan en validar(), ya
      // con todas las partes combinadas.
    }
  }
  return { errores, declarados, libre };
}

export function resolver(doc: OpenApi, ref: string): Esquema {
  const nombre = ref.replace("#/components/schemas/", "");
  const esquema = doc.components.schemas[nombre];
  if (!esquema) throw new Error(`Esquema desconocido: ${ref}`);
  return esquema;
}

/** Lista de diferencias entre `valor` y el esquema; vacía si cumple. */
export function validar(doc: OpenApi, esquema: Esquema, valor: unknown, ruta = "$"): string[] {
  const { errores, declarados, libre } = revisar(doc, esquema, valor, ruta);
  if (esObjeto(valor) && !libre && errores.length === 0) {
    for (const nombre of Object.keys(valor)) if (!declarados.has(nombre)) errores.push(`${ruta}: ${nombre} no existe en el esquema`);
  }
  return errores;
}
