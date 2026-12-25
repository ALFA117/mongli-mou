/**
 * Piezas comunes de los fixtures de Etherfuse v2 (P-06).
 *
 * TODO AQUÍ ES INVENTADO: no hay respuestas grabadas, ni cuentas, órdenes o llaves reales. Las fechas son de 2030
 * para que nadie confunda un fixture con evidencia del sprint, y los emisores y wallets salen de sha256 de un
 * texto: son direcciones G… con formato válido de las que nadie tiene la llave. La única excepción es la persona
 * de prueba de KYC (kyc.ts), que son los valores ficticios que publica la guía de México de Etherfuse.
 *
 * Son módulos .ts y no .json para que `tsc` los compare con src/lib/etherfuse/tipos.ts.
 */

import { createHash } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { PREFIJO_DE_PROBLEMA, type Problema, type TipoDeProblema } from "../../../src/lib/etherfuse/tipos";

export type Metodo = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** Una petición y su respuesta, con la operación del OpenAPI de la que salen. */
export interface Intercambio<Peticion, Respuesta> {
  /** operationId del OpenAPI 2.0.0. */
  operationId: string;
  /** Método y ruta tal como aparecen en el OpenAPI. */
  operacion: `${Metodo} /${string}`;
  /** Qué caso representa. */
  caso: string;
  /** true si la operación responde 403 fuera del sandbox. */
  soloSandbox?: true;
  /** Cuerpo de la petición; null si no lleva. */
  peticion: Peticion | null;
  respuesta: {
    estado: number;
    /** null = respuesta sin cuerpo. */
    tipo: "application/json" | "application/problem+json" | null;
    cuerpo: Respuesta;
  };
}

/** Una entrega de webhook (sección `webhooks` del OpenAPI). */
export interface Entrega<Cuerpo> {
  webhook: string;
  caso: string;
  cuerpo: Cuerpo;
}

const sha256 = (texto: string) => createHash("sha256").update(texto).digest();

/** Dirección G… válida y sin dueño. */
export const direccionInventada = (texto: string) =>
  StrKey.encodeEd25519PublicKey(sha256(`mongli-mou/fixtures/etherfuse-v2/${texto}`));

/** Hash de transacción inventado: 64 hexadecimales. */
export const hashInventado = (texto: string) => sha256(`mongli-mou/fixtures/etherfuse-v2/tx/${texto}`).toString("hex");

/** Dígito verificador de una CLABE: pesos 3, 7, 1 sobre los primeros 17 dígitos. */
export function digitoClabe(cuerpo: string): string {
  const pesos = [3, 7, 1];
  const suma = [...cuerpo].reduce((total, d, i) => total + ((Number(d) * pesos[i % 3]) % 10), 0);
  return String((10 - (suma % 10)) % 10);
}

const clabeInventada = (cuerpo: string) => cuerpo + digitoClabe(cuerpo);

/** Emisor de CETES de los fixtures. NO es el del sandbox: el real se lee de GET /supported_assets. */
export const EMISOR_CETES = direccionInventada("emisor-cetes");
export const CETES = `CETES:${EMISOR_CETES}`;

/** Wallet con trustline de CETES (entrega directa) y wallet sin ella (saldo reclamable). */
export const WALLET_CON_TRUSTLINE = direccionInventada("wallet-con-trustline");
export const WALLET_SIN_TRUSTLINE = direccionInventada("wallet-sin-trustline");

/** CLABE de origen (nuestra, de prueba) y CLABE donde Etherfuse pide el depósito. */
export const CLABE_ORIGEN = clabeInventada("01218000000000417");
export const CLABE_DEPOSITO = clabeInventada("64618000000000982");

/** UUID con forma de v4, numerados para reconocerlos al leer una prueba. */
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const ID = {
  organizacion: uuid(1),
  personaDePrueba: uuid(2),
  cuentaClabe: uuid(11),
  walletConTrustline: uuid(12),
  walletSinTrustline: uuid(13),
  ordenDirecta: uuid(21),
  ordenReclamable: uuid(22),
  suscripcion: uuid(31),
} as const;

/** Problema con la forma de RFC 9457. El `detail` es inventado: nadie debe decidir nada leyéndolo. */
export function problema(
  slug: TipoDeProblema,
  status: number,
  title: string,
  detail: string,
  extra: Partial<Problema> = {},
): Problema {
  return {
    type: `${PREFIJO_DE_PROBLEMA}${slug}`,
    title,
    status,
    detail,
    instance: `tag:etherfuse.com,2030-01-07:R2-00000/${uuid(900)}`,
    ...extra,
  };
}
