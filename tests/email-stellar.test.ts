import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Account, Keypair, MuxedAccount, StrKey } from "@stellar/stellar-sdk";
import {
  asciiDomain,
  isDisposableDomain,
  isRoleLocal,
  isValidSyntax,
  lookupMx,
  suggestDomain,
  verifyEmail,
} from "../src/lib/server/validators/email";
import { baseAccountOfMuxed, stellarKind, verifyStellarAddress } from "../src/lib/server/validators/stellar";

const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const NATIVE_SAC_TESTNET = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

const fakeMx = (map: Record<string, string[]>) => async (domain: string) => {
  const hosts = map[domain];
  if (!hosts) throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
  return hosts.map((exchange, i) => ({ exchange, priority: (hosts.length - i) * 10 }));
};

describe("Correo", () => {
  it("valida sintaxis", () => {
    assert.equal(isValidSyntax("ana.perez+pagos@empresa.com.mx"), true);
    assert.equal(isValidSyntax("ana@localhost"), false);
    assert.equal(isValidSyntax("ana..perez@gmail.com"), false);
    assert.equal(isValidSyntax("@gmail.com"), false);
    assert.equal(isValidSyntax("ana@-gmail.com"), false);
  });

  it("detecta desechables (incluye subdominios)", () => {
    assert.equal(isDisposableDomain("mailinator.com"), true);
    assert.equal(isDisposableDomain("foo.mailinator.com"), true);
    assert.equal(isDisposableDomain("gmail.com"), false);
  });

  it("detecta correos de rol", () => {
    assert.equal(isRoleLocal("admin"), true);
    assert.equal(isRoleLocal("Ventas+mx"), true);
    assert.equal(isRoleLocal("ana"), false);
  });

  it("sugiere dominios con typo", () => {
    assert.equal(suggestDomain("gmial.com", true), "gmail.com");
    assert.equal(suggestDomain("hotmal.com", null), "hotmail.com");
    assert.equal(suggestDomain("outlok.com", false), "outlook.com");
    assert.equal(suggestDomain("gmail.com", true), null);
    // Distancia de edición solo si no hay MX.
    assert.equal(suggestDomain("gmaul.com", false), "gmail.com");
    assert.equal(suggestDomain("mail.com", true), null);
  });

  it("ordena MX por prioridad y trata MX nulo como sin correo", async () => {
    const resolver = async () => [
      { exchange: "b.mx.test", priority: 20 },
      { exchange: "a.mx.test", priority: 10 },
    ];
    assert.deepEqual(await lookupMx("x.com", resolver), ["a.mx.test", "b.mx.test"]);
    assert.deepEqual(await lookupMx("x.com", async () => [{ exchange: ".", priority: 0 }]), []);
  });

  it("devuelve null si el DNS no responde a tiempo", async () => {
    const slow = () => new Promise<never>(() => {});
    assert.equal(await lookupMx("x.com", slow, 50), null);
  });

  it("verifica de punta a punta con resolvedor falso", async () => {
    const resolver = fakeMx({ "empresa.mx": ["mx1.empresa.mx"] });
    const good = await verifyEmail(" Ana@Empresa.MX ", resolver);
    assert.equal(good.ok, true);
    assert.equal(good.email, "Ana@empresa.mx");
    assert.deepEqual(good.mx, ["mx1.empresa.mx"]);

    const typo = await verifyEmail("juan@hotmal.com", resolver);
    assert.equal(typo.ok, false);
    assert.equal(typo.suggestion, "juan@hotmail.com");

    const bad = await verifyEmail("no-es-correo", resolver);
    assert.equal(bad.checks.syntax, false);
    assert.equal(bad.ok, false);
  });
});

describe("entradas-3 · dominios internacionalizados (IDN)", () => {
  it("convierte el dominio a punycode para validar la sintaxis", () => {
    assert.equal(asciiDomain("compañía.mx"), "xn--compaa-7va5a.mx");
    assert.equal(asciiDomain("Empresa.MX"), "empresa.mx");
    assert.equal(isValidSyntax("ventas@compañía.mx"), true);
    assert.equal(isValidSyntax("ventas@xn--compaa-7va5a.mx"), true);
    assert.equal(isValidSyntax("ventas@COMPAÑÍA.MX"), true);
    assert.equal(isValidSyntax("ventas@compan\u0303i\u0301a.mx"), true, "dominio en NFD");
    assert.equal(isValidSyntax("ana@例え.テスト"), true);
  });

  it("sigue rechazando basura: etiquetas vacías, guiones en los extremos, prohibidos, parte local no ASCII", () => {
    assert.equal(isValidSyntax("ventas@compañía..mx"), false);
    assert.equal(isValidSyntax("ventas@-compañía.mx"), false);
    assert.equal(isValidSyntax("ventas@compa ñía.mx"), false);
    assert.equal(isValidSyntax("ventas@compañía"), false, "sin TLD");
    assert.equal(isValidSyntax("ventas@ñ.%.mx"), false);
    assert.equal(isValidSyntax("josé@empresa.mx"), false, "la parte local sigue en ASCII");
    assert.equal(isValidSyntax(`ana@${"ñ".repeat(70)}.mx`), false, "etiqueta de más de 63 en punycode");
  });

  it("revisa los guiones DESPUÉS del mapeo UTS #46: U+FF0D y U+FE63 en el borde de una etiqueta se rechazan", () => {
    for (const d of ["\uFF0Dcompañía.mx", "\uFE63compañía.mx", "compañía\uFF0D.mx", "compañía\uFE63.mx", "ventas.\uFF0Dcompañía.mx"]) {
      assert.equal(asciiDomain(d), "", JSON.stringify(d));
      assert.equal(isValidSyntax(`a@${d}`), false, JSON.stringify(d));
    }
    // En medio de la etiqueta siguen valiendo (se mapean a «-»).
    assert.equal(asciiDomain("mi\uFF0Dcompañía.mx"), asciiDomain("mi-compañía.mx"));
    assert.equal(isValidSyntax("a@mi\uFF0Dcompañía.mx"), true);
  });

  it("también decodifica las etiquetas xn-- que ya llegan en punycode", () => {
    assert.equal(isValidSyntax("a@xn---compaa-dza9a.mx"), false, "«-compañía» en punycode");
    assert.equal(isValidSyntax("a@xn--compaa--cza9a.mx"), false, "«compañía-» en punycode");
    assert.equal(isValidSyntax("a@xn--compaa-7va5a.mx"), true);
  });

  it("consulta el MX y los desechables con la forma ASCII y responde las dos", async () => {
    const asked: string[] = [];
    const resolver = async (domain: string) => {
      asked.push(domain);
      if (domain !== "xn--compaa-7va5a.mx") throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      return [{ exchange: "mx.xn--compaa-7va5a.mx", priority: 10 }];
    };
    const r = await verifyEmail("ventas@Compañía.mx", resolver);
    assert.deepEqual(asked, ["xn--compaa-7va5a.mx"]);
    assert.equal(r.ok, true);
    assert.equal(r.checks.syntax, true);
    assert.equal(r.checks.mx, true);
    assert.equal(r.email, "ventas@compañía.mx");
    assert.equal(r.emailAscii, "ventas@xn--compaa-7va5a.mx");
    assert.equal(r.suggestion, null);
  });

  it("emailAscii es igual al correo si ya era ASCII, y null si la sintaxis no es válida", async () => {
    const resolver = fakeMx({ "empresa.mx": ["mx1.empresa.mx"] });
    assert.equal((await verifyEmail("ana@empresa.mx", resolver)).emailAscii, "ana@empresa.mx");
    assert.equal((await verifyEmail("no-es-correo", resolver)).emailAscii, null);
  });
});

describe("Stellar", () => {
  const kp = Keypair.random();
  const muxed = new MuxedAccount(new Account(USDC_ISSUER, "0"), "42").accountId();

  it("reconoce G, M y C", () => {
    assert.equal(stellarKind(USDC_ISSUER), "G");
    assert.equal(stellarKind(kp.publicKey()), "G");
    assert.equal(stellarKind(muxed), "M");
    assert.equal(stellarKind(NATIVE_SAC_TESTNET), "C");
  });

  it("rechaza checksum alterado y llaves secretas", () => {
    const altered = USDC_ISSUER.slice(0, -1) + (USDC_ISSUER.endsWith("N") ? "M" : "N");
    assert.equal(StrKey.isValidEd25519PublicKey(altered), false);
    assert.equal(stellarKind(altered), null);
    assert.equal(stellarKind(kp.secret()), null);
    assert.equal(stellarKind("hola"), null);
  });

  it("obtiene la cuenta base de una M", () => {
    assert.equal(baseAccountOfMuxed(muxed), USDC_ISSUER);
  });

  it("consulta existencia con dependencias inyectadas", async () => {
    const seen: string[] = [];
    const deps = {
      account: async (id: string) => {
        seen.push(id);
        return id === USDC_ISSUER;
      },
      contract: async () => null,
    };
    const g = await verifyStellarAddress(USDC_ISSUER, "mainnet", deps);
    assert.deepEqual(g, { ok: true, address: USDC_ISSUER, kind: "G", valid: true, exists: true, network: "mainnet" });

    const m = await verifyStellarAddress(muxed, "mainnet", deps);
    assert.equal(m.exists, true);
    assert.equal(seen.at(-1), USDC_ISSUER);

    const unfunded = await verifyStellarAddress(kp.publicKey(), "testnet", deps);
    assert.equal(unfunded.valid, true);
    assert.equal(unfunded.exists, false);
    assert.equal(unfunded.ok, false);

    const c = await verifyStellarAddress(NATIVE_SAC_TESTNET.toLowerCase(), "mainnet", deps);
    assert.equal(c.kind, "C");
    assert.equal(c.exists, null);

    const invalid = await verifyStellarAddress("GABC", "testnet", deps);
    assert.deepEqual(invalid, { ok: false, address: "GABC", kind: null, valid: false, exists: null, network: "testnet" });
  });
});
